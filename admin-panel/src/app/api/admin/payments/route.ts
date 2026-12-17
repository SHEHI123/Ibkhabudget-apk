import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { getDefaultPlanByCode, toEpochMs, toIso } from "@/lib/firebase-admin";
import { getPayVesselConfig } from "@/lib/payvessel";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "payments:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const provider = (url.searchParams.get("provider") ?? "ALL").toUpperCase();
  const status = (url.searchParams.get("status") ?? "ALL").toUpperCase();
  const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();

  const [paymentsSnap, usersSnap, pv] = await Promise.all([
    guard.db.collection("subscription_payments").get(),
    guard.db.collection("users").get(),
    getPayVesselConfig(guard.db)
  ]);

  const userMap = new Map<string, { full_name: string; email: string }>();
  for (const doc of usersSnap.docs) {
    const u = doc.data() as Record<string, unknown>;
    userMap.set(doc.id, {
      full_name: String(u.fullName ?? u.full_name ?? "Customer"),
      email: String(u.email ?? "")
    });
  }

  let items = paymentsSnap.docs
    .map((doc) => {
      const p = doc.data() as Record<string, unknown>;
      const userId = String(p.userId ?? p.user_id ?? "");
      return {
        id: doc.id,
        user_id: userId,
        plan_code: String(p.planCode ?? p.plan_code ?? "FREE"),
        billing_cycle: String(p.billingCycle ?? p.billing_cycle ?? "MONTHLY"),
        amount_minor: Number(p.amountMinor ?? p.amount_minor ?? 0),
        provider: String(p.provider ?? "PAYVESSEL"),
        reference: String(p.reference ?? ""),
        virtual_account_number: String(p.virtualAccountNumber ?? ""),
        virtual_bank_name: String(p.virtualBankName ?? ""),
        verification_status: String(
          p.verificationStatus ?? p.verification_status ?? "PENDING_WEBHOOK"
        ),
        refund_status: String(p.refundStatus ?? p.refund_status ?? "NONE"),
        refund_reason: String(p.refundReason ?? p.refund_reason ?? ""),
        notes: String(p.notes ?? ""),
        created_at: toIso(p.createdAt ?? p.created_at),
        user: userMap.get(userId) ?? null,
        _sortMs: toEpochMs(p.createdAt ?? p.created_at, 0)
      };
    })
    .sort((a, b) => b._sortMs - a._sortMs);

  if (provider !== "ALL") items = items.filter((p) => p.provider.toUpperCase() === provider);
  if (status !== "ALL") items = items.filter((p) => p.verification_status === status);
  if (search) {
    items = items.filter(
      (p) =>
        p.reference.toLowerCase().includes(search) ||
        p.plan_code.toLowerCase().includes(search) ||
        p.virtual_account_number.toLowerCase().includes(search) ||
        (p.user?.email.toLowerCase().includes(search) ?? false) ||
        (p.user?.full_name.toLowerCase().includes(search) ?? false)
    );
  }

  const sliced = items.slice(0, 200).map(({ _sortMs: _ignored, ...rest }) => rest);

  return NextResponse.json({
    items: sliced,
    total: items.length,
    payvesselConfigured: Boolean(pv.apiKey && pv.apiSecret && pv.businessId)
  });
}

export async function POST(req: Request) {
  const guard = await requireAdminSession(req, "payments:verify");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const identifier = String(body.customerIdentifier ?? "").trim();
  const planCode = String(body.planCode ?? "STARTER").trim().toUpperCase();
  const billingCycle =
    String(body.billingCycle ?? "MONTHLY").trim().toUpperCase() === "ANNUAL"
      ? "ANNUAL"
      : "MONTHLY";
  const customRef = String(body.reference ?? "").trim();
  const notes = String(body.notes ?? "").trim();

  if (!identifier) {
    return NextResponse.json(
      { error: "Customer email or User UID is required." },
      { status: 400 }
    );
  }
  if (!["STARTER", "PROFESSIONAL", "BUSINESS_PLUS"].includes(planCode)) {
    return NextResponse.json(
      { error: "Choose STARTER, PROFESSIONAL, or BUSINESS_PLUS." },
      { status: 400 }
    );
  }

  // Resolve target user by UID first, then email
  let targetUserId = "";
  let targetUserEmail = "";
  const directSnap = await guard.db.collection("users").doc(identifier).get();
  if (directSnap.exists) {
    targetUserId = directSnap.id;
    targetUserEmail = String((directSnap.data() as Record<string, unknown>).email ?? "");
  } else {
    const usersSnap = await guard.db.collection("users").get();
    const lower = identifier.toLowerCase();
    for (const uDoc of usersSnap.docs) {
      const u = uDoc.data() as Record<string, unknown>;
      const email = String(u.email ?? "").trim();
      if (email.toLowerCase() === lower) {
        targetUserId = uDoc.id;
        targetUserEmail = email;
        break;
      }
    }
  }

  if (!targetUserId) {
    return NextResponse.json(
      { error: `No customer found matching "${identifier}".` },
      { status: 404 }
    );
  }

  const planSnap = await guard.db.collection("subscription_plans").doc(planCode).get();
  const planData = planSnap.exists ? (planSnap.data() as Record<string, unknown>) : null;
  const fallbackPlan = getDefaultPlanByCode(planCode);
  const defaultAmountMinor =
    billingCycle === "ANNUAL"
      ? Number(planData?.annualPriceMinor ?? fallbackPlan.annualPriceMinor)
      : Number(planData?.monthlyPriceMinor ?? fallbackPlan.monthlyPriceMinor);

  const rawAmountMinor = Number(body.amountMinor);
  const amountMinor =
    Number.isFinite(rawAmountMinor) && rawAmountMinor > 0
      ? Math.round(rawAmountMinor)
      : defaultAmountMinor;

  const reference =
    customRef ||
    `MAN-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const days = billingCycle === "ANNUAL" ? 365 : 30;
  const renewsAtMs = nowMs + days * 86400_000;
  const graceEndsAtMs = nowMs + (days + 5) * 86400_000;

  const existingSubQuery = await guard.db
    .collection("subscriptions")
    .where("userId", "==", targetUserId)
    .limit(1)
    .get();

  const targetSubRef = !existingSubQuery.empty
    ? existingSubQuery.docs[0].ref
    : guard.db.collection("subscriptions").doc(targetUserId);

  const paymentRef = guard.db.collection("subscription_payments").doc();
  await paymentRef.set({
    userId: targetUserId,
    subscriptionId: targetSubRef.id,
    planCode,
    billingCycle,
    amountMinor,
    provider: "MANUAL",
    reference,
    providerTransactionId: reference,
    verificationStatus: "VERIFIED",
    refundStatus: "NONE",
    refundReason: "",
    notes: notes || "Recorded manually by Admin",
    verifiedByAdminId: guard.admin.id,
    verifiedAt: nowIso,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });

  const subPayload = {
    userId: targetUserId,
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

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: "MANUAL_PAYMENT_RECORDED",
    resourceType: "SUBSCRIPTION_PAYMENT",
    resourceId: paymentRef.id,
    req,
    metadata: { targetUserId, targetUserEmail, planCode, billingCycle, amountMinor, reference }
  });

  return NextResponse.json({ ok: true, id: paymentRef.id, reference });
}
