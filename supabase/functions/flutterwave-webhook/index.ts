// Supabase Edge Function: Flutterwave Subscription Webhook Verification
// Deploy with: supabase functions deploy flutterwave-webhook
// Set secrets on server ONLY: FLUTTERWAVE_SECRET_KEY, FLUTTERWAVE_WEBHOOK_HASH, SUPABASE_SERVICE_ROLE_KEY

import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const webhookHash = Deno.env.get("FLUTTERWAVE_WEBHOOK_HASH") ?? "";
  const flwSecret = Deno.env.get("FLUTTERWAVE_SECRET_KEY") ?? "";
  const incomingHash = req.headers.get("verif-hash") ?? "";

  if (!webhookHash || !flwSecret || !timingSafeEqual(incomingHash, webhookHash)) {
    return new Response(JSON.stringify({ error: "Invalid Flutterwave webhook signature" }), {
      status: 401,
      headers: { "Content-Type": "application/json" }
    });
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }

  const eventName = String(payload.event ?? "");
  const data = (payload.data ?? {}) as Record<string, unknown>;
  if (eventName !== "charge.completed" || String(data.status ?? "").toLowerCase() !== "successful") {
    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  }

  const transactionId = String(data.id ?? "").trim();
  const txRef = String(data.tx_ref ?? "").trim();
  const meta = ((payload.meta_data ?? data.meta ?? {}) as Record<string, unknown>);
  const userId = String(meta.user_id ?? "").trim();
  const planCode = String(meta.plan_code ?? "").trim().toUpperCase();
  const billingCycle = String(meta.billing_cycle ?? "MONTHLY").trim().toUpperCase() === "ANNUAL"
    ? "ANNUAL"
    : "MONTHLY";

  if (!transactionId || !txRef || !userId || !planCode) {
    return new Response(JSON.stringify({ error: "Missing required transaction ID, reference, or metadata" }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  );

  // Verify transaction directly with Flutterwave server API
  const verifyRes = await fetch(
    `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`,
    { headers: { Authorization: `Bearer ${flwSecret}` } }
  );
  const verifyJson = await verifyRes.json();
  if (!verifyRes.ok || verifyJson.status !== "success" || verifyJson.data?.status !== "successful") {
    await supabase.from("system_logs").insert({
      level: "WARN",
      service: "FLUTTERWAVE_WEBHOOK",
      message: `Flutterwave server verification failed for ${txRef}`,
      metadata: { transactionId, txRef }
    });
    return new Response(JSON.stringify({ error: "Flutterwave verification failed" }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }

  const verifiedAmountMinor = Math.round(Number(verifyJson.data?.amount ?? 0) * 100);
  const { data: planRow, error: planErr } = await supabase
    .from("subscription_plans")
    .select("code, monthly_price_minor, annual_price_minor")
    .eq("code", planCode)
    .single();

  if (planErr || !planRow) {
    return new Response(JSON.stringify({ error: `Unknown plan code: ${planCode}` }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }

  const expectedMinor = billingCycle === "ANNUAL"
    ? Number(planRow.annual_price_minor)
    : Number(planRow.monthly_price_minor);

  if (verifiedAmountMinor < expectedMinor) {
    return new Response(JSON.stringify({ error: "Verified amount is below plan price" }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }

  const now = new Date();
  const days = billingCycle === "ANNUAL" ? 365 : 30;
  const renewsAt = new Date(now.getTime() + days * 86400 * 1000).toISOString();
  const graceEndsAt = new Date(now.getTime() + (days + 5) * 86400 * 1000).toISOString();

  const { data: subRow, error: subErr } = await supabase
    .from("subscriptions")
    .upsert({
      user_id: userId,
      plan_code: planCode,
      billing_cycle: billingCycle,
      status: "ACTIVE",
      started_at: now.toISOString(),
      renews_at: renewsAt,
      grace_ends_at: graceEndsAt,
      updated_at: now.toISOString()
    }, { onConflict: "user_id" })
    .select("id")
    .single();

  if (subErr || !subRow?.id) {
    return new Response(JSON.stringify({ error: subErr?.message ?? "Subscription update failed" }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }

  const { error: payErr } = await supabase
    .from("subscription_payments")
    .upsert({
      user_id: userId,
      subscription_id: subRow.id,
      plan_code: planCode,
      billing_cycle: billingCycle,
      amount_minor: verifiedAmountMinor,
      provider: "FLUTTERWAVE",
      reference: txRef,
      provider_transaction_id: transactionId,
      verification_status: "VERIFIED",
      verified_at: now.toISOString()
    }, { onConflict: "reference" });

  if (payErr) {
    return new Response(JSON.stringify({ error: payErr.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }

  await supabase.from("system_logs").insert({
    level: "INFO",
    service: "FLUTTERWAVE_WEBHOOK",
    message: `Verified Flutterwave payment ${txRef} for ${planCode} (${billingCycle})`,
    metadata: { userId, transactionId, verifiedAmountMinor }
  });

  return new Response(JSON.stringify({ status: "verified", subscription_id: subRow.id }), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
});
