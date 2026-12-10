import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { ensureCoreSeedData, toEpochMs, toIso } from "@/lib/firebase-admin";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "subscriptions:read");
  if (!guard.ok) return guard.response;

  await ensureCoreSeedData(guard.db);

  const url = new URL(req.url);
  const statusFilter = (url.searchParams.get("status") ?? "ALL").toUpperCase();

  const [plansSnap, subsSnap, usersSnap] = await Promise.all([
    guard.db.collection("subscription_plans").get(),
    guard.db.collection("subscriptions").get(),
    guard.db.collection("users").get()
  ]);

  const plans = plansSnap.docs
    .map((d) => {
      const p = d.data() as Record<string, unknown>;
      return {
        code: String(p.code ?? d.id),
        name: String(p.name ?? d.id),
        monthly_price_minor: Number(p.monthlyPriceMinor ?? p.monthly_price_minor ?? 0),
        annual_price_minor: Number(p.annualPriceMinor ?? p.annual_price_minor ?? 0),
        max_products: Number(p.maxProducts ?? p.max_products ?? 20),
        max_businesses: Number(p.maxBusinesses ?? p.max_businesses ?? 1),
        features_summary: String(p.featuresSummary ?? p.features_summary ?? "")
      };
    })
    .sort((a, b) => a.monthly_price_minor - b.monthly_price_minor);

  const userMap = new Map<string, { full_name: string; email: string }>();
  for (const doc of usersSnap.docs) {
    const u = doc.data() as Record<string, unknown>;
    userMap.set(doc.id, {
      full_name: String(u.fullName ?? u.full_name ?? "User"),
      email: String(u.email ?? "")
    });
  }

  let subscriptions = subsSnap.docs
    .map((doc) => {
      const s = doc.data() as Record<string, unknown>;
      const userId = String(s.userId ?? s.user_id ?? doc.id);
      return {
        id: doc.id,
        user_id: userId,
        plan_code: String(s.planCode ?? s.plan_code ?? "FREE"),
        billing_cycle: String(s.billingCycle ?? s.billing_cycle ?? "MONTHLY"),
        status: String(s.status ?? "ACTIVE"),
        renews_at: toIso(s.renewsAt ?? s.renews_at),
        user: userMap.get(userId) ?? null,
        _sortMs: toEpochMs(s.updatedAt ?? s.updated_at, 0)
      };
    })
    .sort((a, b) => b._sortMs - a._sortMs);

  if (statusFilter !== "ALL") {
    subscriptions = subscriptions.filter((s) => s.status === statusFilter);
  }

  return NextResponse.json({
    plans,
    subscriptions: subscriptions.slice(0, 200).map(({ _sortMs: _ignored, ...rest }) => rest)
  });
}

export async function PATCH(req: Request) {
  const guard = await requireAdminSession(req, "subscriptions:write");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const kind = String(body.kind ?? "").toUpperCase();

  if (kind === "UPDATE_PLAN") {
    const code = String(body.code ?? "").trim().toUpperCase();
    const monthlyPriceMinor = Number(body.monthlyPriceMinor);
    const annualPriceMinor = Number(body.annualPriceMinor);
    const maxProducts = Number(body.maxProducts);
    const maxBusinesses = Number(body.maxBusinesses);
    const featuresSummary = String(body.featuresSummary ?? "").trim();

    if (!code || Number.isNaN(monthlyPriceMinor) || Number.isNaN(annualPriceMinor)) {
      return NextResponse.json({ error: "Valid plan code and prices are required." }, { status: 400 });
    }

    await guard.db
      .collection("subscription_plans")
      .doc(code)
      .set(
        {
          code,
          monthlyPriceMinor: Math.max(0, Math.round(monthlyPriceMinor)),
          annualPriceMinor: Math.max(0, Math.round(annualPriceMinor)),
          maxProducts: Math.round(maxProducts),
          maxBusinesses: Math.max(1, Math.round(maxBusinesses)),
          featuresSummary,
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );

    await writeAdminAuditLog({
      db: guard.db,
      admin: guard.admin,
      action: "SUBSCRIPTION_PLAN_UPDATED",
      resourceType: "SUBSCRIPTION_PLAN",
      resourceId: code,
      req,
      metadata: { monthlyPriceMinor, annualPriceMinor, maxProducts, maxBusinesses }
    });
    return NextResponse.json({ ok: true });
  }

  if (kind === "UPDATE_SUBSCRIPTION") {
    const subscriptionId = String(body.subscriptionId ?? "").trim();
    const planCode = String(body.planCode ?? "").trim().toUpperCase();
    const status = String(body.status ?? "").trim().toUpperCase();
    const extendDays = Number(body.extendDays ?? 0);

    if (!subscriptionId) {
      return NextResponse.json({ error: "subscriptionId is required." }, { status: 400 });
    }

    const subRef = guard.db.collection("subscriptions").doc(subscriptionId);
    const subSnap = await subRef.get();
    if (!subSnap.exists) {
      return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
    }

    const existing = subSnap.data() as Record<string, unknown>;
    const currentRenewsMs = toEpochMs(existing.renewsAt ?? existing.renews_at, Date.now());
    const effectiveBase = currentRenewsMs > Date.now() ? currentRenewsMs : Date.now();
    const nextRenewsMs =
      extendDays > 0 ? effectiveBase + extendDays * 86400_000 : currentRenewsMs;

    await subRef.update({
      ...(planCode ? { planCode } : {}),
      ...(status ? { status } : {}),
      renewsAt: nextRenewsMs,
      updatedAt: FieldValue.serverTimestamp()
    });

    await writeAdminAuditLog({
      db: guard.db,
      admin: guard.admin,
      action: "CUSTOMER_SUBSCRIPTION_UPDATED",
      resourceType: "SUBSCRIPTION",
      resourceId: subscriptionId,
      req,
      metadata: { planCode, status, extendDays }
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported update kind." }, { status: 400 });
}
