import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { confirmPayVesselTransaction, getPayVesselConfig } from "@/lib/payvessel";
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
  const trackingReference = String(payment.trackingReference ?? "").trim();
  const userId = String(payment.userId ?? payment.user_id ?? "");
  const planCode = String(payment.planCode ?? payment.plan_code ?? "STARTER");
  const billingCycle = String(payment.billingCycle ?? payment.billing_cycle ?? "MONTHLY");

  let verifiedOk = false;
  let providerTxId = String(payment.providerTransactionId ?? payment.provider_transaction_id ?? "");
  let verifiedAmountMinor = Number(payment.amountMinor ?? payment.amount_minor ?? 0);
  let gatewayMessage = "";

  if (provider === "PAYVESSEL") {
    const pv = await getPayVesselConfig(guard.db);
    if (!pv.apiKey || !pv.apiSecret) {
      return NextResponse.json(
        { error: "PayVessel API Key and Secret Key are not configured." },
        { status: 503 }
      );
    }

    const candidates = Array.from(new Set([reference, trackingReference].filter(Boolean)));
    for (const candidate of candidates) {
      const check = await confirmPayVesselTransaction(pv, candidate);
      gatewayMessage = check.message;
      if (check.paid) {
        verifiedOk = true;
        providerTxId = check.transactionId || candidate;
        if (check.amountMinor > 0) verifiedAmountMinor = check.amountMinor;
        break;
      }
    }
  } else if (provider === "MANUAL") {
    verifiedOk = true;
    providerTxId = providerTxId || `MANUAL-${Date.now()}`;
    gatewayMessage = "Verified by Super Admin";
  } else {
    return NextResponse.json(
      { error: `Legacy provider ${provider} is no longer supported; use PAYVESSEL or MANUAL.` },
      { status: 400 }
    );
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
    service: "PAYVESSEL_WEBHOOK",
    message: `Admin verification for ${reference}: ${nextStatus} (${gatewayMessage})`,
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
      { error: `PayVessel verification returned ${nextStatus}: ${gatewayMessage}` },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, verification_status: nextStatus });
}
