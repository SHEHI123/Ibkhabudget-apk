import { FieldValue } from "firebase-admin/firestore";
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

  const paymentRef = guard.db.collection("subscription_payments").doc(paymentId);
  const paymentSnap = await paymentRef.get();
  if (!paymentSnap.exists) {
    return NextResponse.json({ error: "Payment record not found." }, { status: 404 });
  }

  const payment = paymentSnap.data() as Record<string, unknown>;
  const provider = String(payment.provider ?? "").toUpperCase();
  const reference = String(payment.reference ?? "");
  const userId = String(payment.userId ?? payment.user_id ?? "");
  const planCode = String(payment.planCode ?? payment.plan_code ?? "STARTER");
  const billingCycle = String(payment.billingCycle ?? payment.billing_cycle ?? "MONTHLY");

  let verifiedOk = false;
  let providerTxId = String(payment.providerTransactionId ?? payment.provider_transaction_id ?? "");
  let verifiedAmountMinor = Number(payment.amountMinor ?? payment.amount_minor ?? 0);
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
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secret}` } }
    );
    const json = await res.json();
    verifiedOk = res.ok && json.data?.status === "success";
    providerTxId = String(json.data?.id ?? reference);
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
      : `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`;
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

  await paymentRef.update({
    verificationStatus: nextStatus,
    providerTransactionId: providerTxId,
    amountMinor: verifiedAmountMinor,
    verifiedByAdminId: guard.admin.id,
    ...(verifiedOk ? { verifiedAt: nowIso } : {}),
    updatedAt: FieldValue.serverTimestamp()
  });

  if (verifiedOk && userId) {
    const days = billingCycle.toUpperCase() === "ANNUAL" ? 365 : 30;
    const nowMs = Date.now();
    const renewsAtMs = nowMs + days * 86400_000;
    const graceEndsAtMs = nowMs + (days + 5) * 86400_000;

    const existingSubQuery = await guard.db
      .collection("subscriptions")
      .where("userId", "==", userId)
      .limit(1)
      .get();

    const targetSubRef = !existingSubQuery.empty
      ? existingSubQuery.docs[0].ref
      : guard.db.collection("subscriptions").doc(userId);

    const subPayload = {
      userId,
      planCode,
      billingCycle,
      status: "ACTIVE",
      startedAt: nowMs,
      renewsAt: renewsAtMs,
      graceEndsAt: graceEndsAtMs,
      updatedAt: FieldValue.serverTimestamp()
    };

    if (!existingSubQuery.empty) {
      await targetSubRef.update(subPayload);
    } else {
      await targetSubRef.set({
        ...subPayload,
        createdAt: FieldValue.serverTimestamp()
      });
    }
  }

  await guard.db.collection("system_logs").add({
    level: verifiedOk ? "INFO" : "WARN",
    service: provider === "PAYSTACK" ? "PAYSTACK_WEBHOOK" : "FLUTTERWAVE_WEBHOOK",
    message: `Manual server verification for ${reference}: ${nextStatus} (${gatewayMessage})`,
    metadata: { paymentId: paymentSnap.id, providerTxId },
    createdAt: FieldValue.serverTimestamp()
  });

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: verifiedOk ? "PAYMENT_VERIFIED_MANUALLY" : "PAYMENT_VERIFICATION_FAILED",
    resourceType: "SUBSCRIPTION_PAYMENT",
    resourceId: paymentSnap.id,
    req,
    metadata: { reference, provider, nextStatus }
  });

  if (!verifiedOk) {
    return NextResponse.json(
      { error: `Gateway verification returned ${nextStatus}: ${gatewayMessage}` },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, verification_status: nextStatus });
}
