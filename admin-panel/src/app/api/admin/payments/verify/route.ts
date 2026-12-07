import { NextResponse } from "next/server";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function POST(req: Request) {
  const guard = await requireAdminSession(req, "payments:verify");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const paymentId = String(body.paymentId ?? "").trim();
  if (!paymentId) {
    return NextResponse.json({ error: "paymentId is required." }, { status: 400 });
  }

  const { data: payment, error: fetchErr } = await guard.supabase
    .from("subscription_payments")
    .select("*")
    .eq("id", paymentId)
    .single();

  if (fetchErr || !payment) {
    return NextResponse.json({ error: "Payment record not found." }, { status: 404 });
  }

  const provider = String(payment.provider).toUpperCase();
  let verifiedOk = false;
  let providerTxId = String(payment.provider_transaction_id ?? "");
  let verifiedAmountMinor = Number(payment.amount_minor);
  let gatewayMessage = "";

  if (provider === "PAYSTACK") {
    const secret = (process.env.PAYSTACK_SECRET_KEY ?? "").trim();
    if (!secret) {
      return NextResponse.json(
        { error: "PAYSTACK_SECRET_KEY is not configured on the server." },
        { status: 503 }
      );
    }
    const res = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(payment.reference)}`,
      { headers: { Authorization: `Bearer ${secret}` } }
    );
    const json = await res.json();
    verifiedOk = res.ok && json.data?.status === "success";
    providerTxId = String(json.data?.id ?? payment.reference);
    if (json.data?.amount) verifiedAmountMinor = Number(json.data.amount);
    gatewayMessage = String(json.message ?? json.data?.gateway_response ?? "");
  } else if (provider === "FLUTTERWAVE") {
    const secret = (process.env.FLUTTERWAVE_SECRET_KEY ?? "").trim();
    if (!secret) {
      return NextResponse.json(
        { error: "FLUTTERWAVE_SECRET_KEY is not configured on the server." },
        { status: 503 }
      );
    }
    const verifyEndpoint = providerTxId
      ? `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(providerTxId)}/verify`
      : `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(payment.reference)}`;
    const res = await fetch(verifyEndpoint, {
      headers: { Authorization: `Bearer ${secret}` }
    });
    const json = await res.json();
    verifiedOk = res.ok && json.status === "success" && json.data?.status === "successful";
    providerTxId = String(json.data?.id ?? providerTxId);
    if (json.data?.amount) verifiedAmountMinor = Math.round(Number(json.data.amount) * 100);
    gatewayMessage = String(json.message ?? "");
  } else {
    return NextResponse.json({ error: `Unsupported provider: ${provider}` }, { status: 400 });
  }

  const nowIso = new Date().toISOString();
  const nextStatus = verifiedOk ? "VERIFIED" : "FAILED";

  await guard.supabase
    .from("subscription_payments")
    .update({
      verification_status: nextStatus,
      provider_transaction_id: providerTxId,
      amount_minor: verifiedAmountMinor,
      verified_at: verifiedOk ? nowIso : null
    })
    .eq("id", payment.id);

  if (verifiedOk) {
    const days = String(payment.billing_cycle).toUpperCase() === "ANNUAL" ? 365 : 30;
    const renewsAt = new Date(Date.now() + days * 86400_000).toISOString();
    const graceEndsAt = new Date(Date.now() + (days + 5) * 86400_000).toISOString();
    await guard.supabase
      .from("subscriptions")
      .upsert(
        {
          user_id: payment.user_id,
          plan_code: payment.plan_code,
          billing_cycle: payment.billing_cycle,
          status: "ACTIVE",
          started_at: nowIso,
          renews_at: renewsAt,
          grace_ends_at: graceEndsAt,
          updated_at: nowIso
        },
        { onConflict: "user_id" }
      );
  }

  await guard.supabase.from("system_logs").insert({
    level: verifiedOk ? "INFO" : "WARN",
    service: provider === "PAYSTACK" ? "PAYSTACK_WEBHOOK" : "FLUTTERWAVE_WEBHOOK",
    message: `Manual server verification for ${payment.reference}: ${nextStatus} (${gatewayMessage})`,
    metadata: { paymentId: payment.id, providerTxId }
  });

  await writeAdminAuditLog({
    supabase: guard.supabase,
    admin: guard.admin,
    action: verifiedOk ? "PAYMENT_VERIFIED_MANUALLY" : "PAYMENT_VERIFICATION_FAILED",
    resourceType: "SUBSCRIPTION_PAYMENT",
    resourceId: payment.id,
    req,
    metadata: { reference: payment.reference, provider, nextStatus }
  });

  if (!verifiedOk) {
    return NextResponse.json(
      { error: `Gateway verification returned ${nextStatus}: ${gatewayMessage}` },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, verification_status: nextStatus });
}
