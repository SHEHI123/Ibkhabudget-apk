// Supabase Edge Function: Paystack Subscription Webhook Verification
// Deploy with: supabase functions deploy paystack-webhook
// Set secrets on server ONLY: PAYSTACK_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY

import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

async function verifyPaystackSignature(rawBody: string, signature: string, secret: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"]
  );
  const sigBytes = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const computedHex = Array.from(new Uint8Array(sigBytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return computedHex === signature;
}

serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const secret = Deno.env.get("PAYSTACK_SECRET_KEY") ?? "";
  const signature = req.headers.get("x-paystack-signature") ?? "";
  const rawBody = await req.text();

  if (!secret || !(await verifyPaystackSignature(rawBody, signature, secret))) {
    return new Response(JSON.stringify({ error: "Invalid webhook signature" }), { status: 401 });
  }

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload" }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }

  if (payload.event !== "charge.success") {
    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  }

  const reference = String(payload.data?.reference ?? "").trim();
  const metadata = payload.data?.metadata ?? {};
  const userId = String(metadata.user_id ?? "").trim();
  const planCode = String(metadata.plan_code ?? "").trim().toUpperCase();
  const billingCycle = String(metadata.billing_cycle ?? "MONTHLY").trim().toUpperCase() === "ANNUAL"
    ? "ANNUAL"
    : "MONTHLY";

  if (!reference || !userId || !planCode) {
    return new Response(JSON.stringify({ error: "Missing required payment reference or metadata" }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  );

  // Verify transaction server-side against Paystack API
  const verifyRes = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secret}` }
  });
  const verifyJson = await verifyRes.json();
  if (!verifyRes.ok || verifyJson.data?.status !== "success") {
    return new Response(JSON.stringify({ error: "Verification failed" }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  }

  const verifiedAmountMinor = Number(verifyJson.data?.amount ?? payload.data?.amount ?? 0);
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
    return new Response(JSON.stringify({ error: "Paid amount is less than required plan price" }), {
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
    return new Response(JSON.stringify({ error: subErr?.message ?? "Failed to update subscription" }), {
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
      provider: "PAYSTACK",
      reference,
      provider_transaction_id: String(verifyJson.data?.id ?? reference),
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
    service: "PAYSTACK_WEBHOOK",
    message: `Verified Paystack payment ${reference} for ${planCode} (${billingCycle})`,
    metadata: { userId, reference, verifiedAmountMinor }
  });

  return new Response(JSON.stringify({ status: "verified", subscription_id: subRow.id }), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
});
