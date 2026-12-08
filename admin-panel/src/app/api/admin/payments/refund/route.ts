import { FieldValue } from "firebase-admin/firestore";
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

  const paymentRef = guard.db.collection("subscription_payments").doc(paymentId);
  const paymentSnap = await paymentRef.get();
  if (!paymentSnap.exists) {
    return NextResponse.json({ error: "Payment record not found." }, { status: 404 });
  }

  const payment = paymentSnap.data() as Record<string, unknown>;
  const verificationStatus = String(payment.verificationStatus ?? payment.verification_status ?? "");
  const refundStatus = String(payment.refundStatus ?? payment.refund_status ?? "NONE");
  const provider = String(payment.provider ?? "").toUpperCase();
  const reference = String(payment.reference ?? "");
  const amountMinor = Number(payment.amountMinor ?? payment.amount_minor ?? 0);
  const subscriptionId = String(payment.subscriptionId ?? payment.subscription_id ?? "");
  const userId = String(payment.userId ?? payment.user_id ?? "");

  if (verificationStatus !== "VERIFIED") {
    return NextResponse.json({ error: "Only verified payments can be refunded." }, { status: 400 });
  }
  if (refundStatus === "REFUNDED") {
    return NextResponse.json({ error: "This payment has already been refunded." }, { status: 409 });
  }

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
        transaction: reference,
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
    const txId = String(payment.providerTransactionId ?? payment.provider_transaction_id ?? "").trim();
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
          amount: amountMinor / 100,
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

  await paymentRef.update({
    refundStatus: "REFUNDED",
    refundReason: reason,
    refundedAt: FieldValue.serverTimestamp(),
    refundedBy: guard.admin.id,
    updatedAt: FieldValue.serverTimestamp()
  });

  if (subscriptionId) {
    const subRef = guard.db.collection("subscriptions").doc(subscriptionId);
    const subSnap = await subRef.get();
    if (subSnap.exists) {
      await subRef.update({ status: "CANCELLED", updatedAt: FieldValue.serverTimestamp() });
    } else if (userId) {
      const q = await guard.db.collection("subscriptions").where("userId", "==", userId).limit(1).get();
      if (!q.empty) {
        await q.docs[0].ref.update({ status: "CANCELLED", updatedAt: FieldValue.serverTimestamp() });
      }
    }
  }

  await guard.db.collection("system_logs").add({
    level: "INFO",
    service: provider === "PAYSTACK" ? "PAYSTACK_WEBHOOK" : "FLUTTERWAVE_WEBHOOK",
    message: `Refunded payment ${reference} (${amountMinor} minor)`,
    metadata: { paymentId: paymentSnap.id, reason },
    createdAt: FieldValue.serverTimestamp()
  });

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: "PAYMENT_REFUNDED",
    resourceType: "SUBSCRIPTION_PAYMENT",
    resourceId: paymentSnap.id,
    justification: reason,
    req,
    metadata: { reference, amountMinor }
  });

  return NextResponse.json({ ok: true });
}
