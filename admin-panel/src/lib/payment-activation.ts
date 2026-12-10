import { FieldValue, Firestore } from "firebase-admin/firestore";

export interface GatewayActivationInput {
  db: Firestore;
  provider: "PAYSTACK" | "FLUTTERWAVE";
  reference: string;
  providerTransactionId: string;
  paidAmountMinor: number;
  metadataUserId?: string;
  metadataPlanCode?: string;
  metadataBillingCycle?: string;
  metadataBusinessId?: string;
  rawGatewayMessage?: string;
}

export interface GatewayActivationResult {
  ok: boolean;
  alreadyVerified?: boolean;
  reason?: string;
  paymentId?: string;
  userId?: string;
  planCode?: string;
}

export async function activateSubscriptionFromGateway(
  input: GatewayActivationInput
): Promise<GatewayActivationResult> {
  const { db, provider, reference, providerTransactionId, paidAmountMinor } = input;
  if (!reference) {
    return { ok: false, reason: "Missing transaction reference" };
  }

  const existingQuery = await db
    .collection("subscription_payments")
    .where("reference", "==", reference)
    .limit(1)
    .get();

  const existingDoc = existingQuery.empty ? null : existingQuery.docs[0];
  const existingData = (existingDoc?.data() ?? {}) as Record<string, unknown>;

  if (
    existingDoc &&
    String(existingData.verificationStatus ?? existingData.verification_status ?? "") === "VERIFIED"
  ) {
    return {
      ok: true,
      alreadyVerified: true,
      paymentId: existingDoc.id,
      userId: String(existingData.userId ?? existingData.user_id ?? input.metadataUserId ?? ""),
      planCode: String(existingData.planCode ?? existingData.plan_code ?? input.metadataPlanCode ?? "")
    };
  }

  const userId = String(existingData.userId ?? existingData.user_id ?? input.metadataUserId ?? "").trim();
  const planCode = String(
    existingData.planCode ?? existingData.plan_code ?? input.metadataPlanCode ?? "STARTER"
  )
    .trim()
    .toUpperCase();
  const billingCycle = String(
    existingData.billingCycle ?? existingData.billing_cycle ?? input.metadataBillingCycle ?? "MONTHLY"
  )
    .trim()
    .toUpperCase();

  if (!userId) {
    await db.collection("system_logs").add({
      level: "WARN",
      service: provider === "PAYSTACK" ? "PAYSTACK_WEBHOOK" : "FLUTTERWAVE_WEBHOOK",
      message: `Webhook received for ${reference} without matching userId.`,
      metadata: { reference, providerTransactionId, paidAmountMinor },
      createdAt: FieldValue.serverTimestamp()
    });
    return { ok: false, reason: "Missing userId on payment record or metadata" };
  }

  const planSnap = await db.collection("subscription_plans").doc(planCode).get();
  if (planSnap.exists) {
    const plan = planSnap.data() as Record<string, unknown>;
    const expectedMinor =
      billingCycle === "ANNUAL"
        ? Number(plan.annualPriceMinor ?? plan.annual_price_minor ?? 0)
        : Number(plan.monthlyPriceMinor ?? plan.monthly_price_minor ?? 0);
    if (expectedMinor > 0 && paidAmountMinor < expectedMinor) {
      await db.collection("system_logs").add({
        level: "ERROR",
        service: provider === "PAYSTACK" ? "PAYSTACK_WEBHOOK" : "FLUTTERWAVE_WEBHOOK",
        message: `Underpaid webhook rejected for ${reference}: got ${paidAmountMinor}, expected ${expectedMinor}.`,
        metadata: { userId, planCode, billingCycle, paidAmountMinor, expectedMinor },
        createdAt: FieldValue.serverTimestamp()
      });
      return { ok: false, reason: "Paid amount is lower than expected plan price" };
    }
  }

  const days = billingCycle === "ANNUAL" ? 365 : 30;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const renewsAtMs = nowMs + days * 86400_000;
  const graceEndsAtMs = nowMs + (days + 5) * 86400_000;

  const existingSubQuery = await db
    .collection("subscriptions")
    .where("userId", "==", userId)
    .limit(1)
    .get();
  const targetSubRef = !existingSubQuery.empty
    ? existingSubQuery.docs[0].ref
    : db.collection("subscriptions").doc(userId);

  const paymentRef =
    existingDoc?.ref ??
    db
      .collection("subscription_payments")
      .doc(`pay_${reference.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 100)}`);

  const batch = db.batch();

  const paymentPayload = {
    userId,
    subscriptionId: targetSubRef.id,
    planCode,
    billingCycle,
    amountMinor: Math.max(0, Math.round(paidAmountMinor)),
    provider,
    reference,
    providerTransactionId,
    verificationStatus: "VERIFIED",
    verifiedByAdminId: "WEBHOOK_AUTO",
    verifiedAt: nowIso,
    updatedAt: FieldValue.serverTimestamp()
  };

  if (existingDoc) {
    batch.update(paymentRef, paymentPayload);
  } else {
    batch.set(paymentRef, {
      ...paymentPayload,
      createdAt: FieldValue.serverTimestamp()
    });
  }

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
    batch.update(targetSubRef, subPayload);
  } else {
    batch.set(targetSubRef, {
      ...subPayload,
      createdAt: FieldValue.serverTimestamp()
    });
  }

  let businessId = String(input.metadataBusinessId ?? "").trim();
  if (!businessId) {
    const bizSnap = await db
      .collection("businesses")
      .where("ownerUserId", "==", userId)
      .limit(1)
      .get();
    businessId = bizSnap.empty ? "" : bizSnap.docs[0].id;
  }

  if (businessId) {
    const notifRef = db.collection("notifications").doc();
    batch.set(notifRef, {
      ownerUserId: userId,
      businessId,
      type: "SUBSCRIPTION",
      title: `${planCode} Plan Activated`,
      message: `Your ${provider} payment (${reference}) was automatically verified. Enjoy full ${planCode} access.`,
      referenceId: reference,
      read: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
  }

  batch.set(db.collection("system_logs").doc(), {
    level: "INFO",
    service: provider === "PAYSTACK" ? "PAYSTACK_WEBHOOK" : "FLUTTERWAVE_WEBHOOK",
    message: `Automatic webhook verified ${reference} (${planCode} ${billingCycle})${input.rawGatewayMessage ? ` - ${input.rawGatewayMessage}` : ""}`,
    metadata: { userId, planCode, billingCycle, paymentId: paymentRef.id, providerTransactionId },
    createdAt: FieldValue.serverTimestamp()
  });

  await batch.commit();

  return {
    ok: true,
    alreadyVerified: false,
    paymentId: paymentRef.id,
    userId,
    planCode
  };
}
