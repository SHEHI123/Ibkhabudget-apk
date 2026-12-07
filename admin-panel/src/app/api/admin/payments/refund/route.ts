import { NextResponse } from "next/server";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function POST(req: Request) {
  const guard = await requireAdminSession(req, "payments:refund");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const paymentId = String(body.paymentId ?? "").trim();
  const reason = String(body.reason ?? "").trim();
  if (!paymentId || reason.length < 5) {
    return NextResponse.json(
      { error: "paymentId and refund reason (at least 5 characters) are required." },
      { status: 400 }
    );
  }

  const { data: payment, error: fetchErr } = await guard.supabase
    .from("subscription_payments")
    .select("*")
    .eq("id", paymentId)
    .single();

  if (fetchErr || !payment) {
    return NextResponse.json({ error: "Payment record not found." }, { status: 404 });
  }
  if (payment.verification_status !== "VERIFIED") {
    return NextResponse.json({ error: "Only verified payments can be refunded." }, { status: 400 });
  }
  if (payment.refund_status === "REFUNDED") {
    return NextResponse.json({ error: "This payment has already been refunded." }, { status: 409 });
  }

  const provider = String(payment.provider).toUpperCase();
  if (provider === "PAYSTACK") {
    const secret = (process.env.PAYSTACK_SECRET_KEY ?? "").trim();
    if (!secret) {
      return NextResponse.json(
        { error: "PAYSTACK_SECRET_KEY is not configured on the server." },
        { status: 503 }
      );
    }
    const res = await fetch("https://api.paystack.co/refund", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        transaction: payment.reference,
        merchant_note: reason
      })
    });
    const json = await res.json();
    if (!res.ok || !json.status) {
      return NextResponse.json(
        { error: `Paystack refund rejected: ${json.message ?? "Gateway error"}` },
        { status: 400 }
      );
    }
  } else if (provider === "FLUTTERWAVE") {
    const secret = (process.env.FLUTTERWAVE_SECRET_KEY ?? "").trim();
    const txId = String(payment.provider_transaction_id ?? "").trim();
    if (!secret || !txId) {
      return NextResponse.json(
        { error: "FLUTTERWAVE_SECRET_KEY and provider transaction ID are required for Flutterwave refunds." },
        { status: 503 }
      );
    }
    const res = await fetch(
      `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(txId)}/refund`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          amount: Number(payment.amount_minor) / 100,
          comments: reason
        })
      }
    );
    const json = await res.json();
    if (!res.ok || json.status !== "success") {
      return NextResponse.json(
        { error: `Flutterwave refund rejected: ${json.message ?? "Gateway error"}` },
        { status: 400 }
      );
    }
  } else {
    return NextResponse.json({ error: `Unsupported provider: ${provider}` }, { status: 400 });
  }

  const nowIso = new Date().toISOString();
  await guard.supabase
    .from("subscription_payments")
    .update({
      refund_status: "REFUNDED",
      refund_reason: reason,
      refunded_at: nowIso,
      refunded_by: guard.admin.id
    })
    .eq("id", payment.id);

  await guard.supabase
    .from("subscriptions")
    .update({ status: "CANCELLED", updated_at: nowIso })
    .eq("id", payment.subscription_id);

  await guard.supabase.from("system_logs").insert({
    level: "INFO",
    service: provider === "PAYSTACK" ? "PAYSTACK_WEBHOOK" : "FLUTTERWAVE_WEBHOOK",
    message: `Refunded payment ${payment.reference} (${payment.amount_minor} minor)`,
    metadata: { paymentId: payment.id, reason }
  });

  await writeAdminAuditLog({
    supabase: guard.supabase,
    admin: guard.admin,
    action: "PAYMENT_REFUNDED",
    resourceType: "SUBSCRIPTION_PAYMENT",
    resourceId: payment.id,
    justification: reason,
    req,
    metadata: { reference: payment.reference, amountMinor: payment.amount_minor }
  });

  return NextResponse.json({ ok: true });
}
