import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import {
  DEFAULT_SUBSCRIPTION_PLANS,
  ensureCoreSeedData,
  getDefaultPlanByCode,
  toEpochMs,
  toIso,
  toIsoOrNull
} from "@/lib/firebase-admin";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

const DAY_MS = 86400_000;
const GRACE_DAYS = 5;

function computeEffectiveStatus(
  rawStatus: string,
  planCode: string,
  renewsAtMs: number,
  graceEndsAtMs: number,
  nowMs: number
): string {
  const upperRaw = (rawStatus || "ACTIVE").toUpperCase();
  const upperPlan = (planCode || "FREE").toUpperCase();
  if (upperPlan === "FREE") {
    return upperRaw === "CANCELLED" ? "CANCELLED" : "ACTIVE";
  }
  if (upperRaw === "EXPIRED" || upperRaw === "CANCELLED") return upperRaw;
  if (upperRaw === "GRACE") {
    return nowMs > graceEndsAtMs ? "EXPIRED" : "GRACE";
  }
  if (nowMs <= renewsAtMs) return "ACTIVE";
  if (nowMs <= graceEndsAtMs) return "GRACE";
  return "EXPIRED";
}

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "subscriptions:read");
  if (!guard.ok) return guard.response;

  await ensureCoreSeedData(guard.db);

  const url = new URL(req.url);
  const statusFilter = (url.searchParams.get("status") ?? "ALL").toUpperCase();
  const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();

  const [plansSnap, subsSnap, usersSnap] = await Promise.all([
    guard.db.collection("subscription_plans").get(),
    guard.db.collection("subscriptions").get(),
    guard.db.collection("users").get()
  ]);

  const plans = plansSnap.docs
    .map((d) => {
      const p = d.data() as Record<string, unknown>;
      const code = String(p.code ?? d.id).toUpperCase();
      const def = getDefaultPlanByCode(code);
      return {
        code,
        name: String(p.name ?? def.name),
        monthly_price_minor: Number(p.monthlyPriceMinor ?? p.monthly_price_minor ?? def.monthlyPriceMinor),
        annual_price_minor: Number(p.annualPriceMinor ?? p.annual_price_minor ?? def.annualPriceMinor),
        max_products: Number(p.maxProducts ?? p.max_products ?? def.maxProducts),
        max_businesses: Number(p.maxBusinesses ?? p.max_businesses ?? def.maxBusinesses),
        max_branches: Number(p.maxBranches ?? p.max_branches ?? def.maxBranches),
        max_staff: Number(p.maxStaff ?? p.max_staff ?? def.maxStaff),
        monthly_export_limit: Number(
          p.monthlyExportLimit ?? p.monthly_export_limit ?? def.monthlyExportLimit
        ),
        feature_bulk_import: Boolean(p.featureBulkImport ?? def.featureBulkImport),
        feature_quotes: Boolean(p.featureQuotes ?? def.featureQuotes),
        feature_wholesale: Boolean(p.featureWholesale ?? def.featureWholesale),
        feature_starter_reports: Boolean(p.featureStarterReports ?? def.featureStarterReports),
        feature_cash_shifts: Boolean(p.featureCashShifts ?? def.featureCashShifts),
        feature_auto_reorder: Boolean(p.featureAutoReorder ?? def.featureAutoReorder),
        feature_deep_analytics: Boolean(p.featureDeepAnalytics ?? def.featureDeepAnalytics),
        feature_branch_transfers: Boolean(p.featureBranchTransfers ?? def.featureBranchTransfers),
        feature_audit_export: Boolean(p.featureAuditExport ?? def.featureAuditExport),
        features_summary: String(p.featuresSummary ?? p.features_summary ?? def.featuresSummary)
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

  const nowMs = Date.now();
  const allSubscriptions = subsSnap.docs
    .map((doc) => {
      const s = doc.data() as Record<string, unknown>;
      const userId = String(s.userId ?? s.user_id ?? doc.id);
      const planCode = String(s.planCode ?? s.plan_code ?? "FREE").toUpperCase();
      const rawStatus = String(s.status ?? "ACTIVE").toUpperCase();
      const renewsAtMs = toEpochMs(s.renewsAt ?? s.renews_at, nowMs + 365 * DAY_MS);
      const rawGraceMs = toEpochMs(s.graceEndsAt ?? s.grace_ends_at, 0);
      const graceEndsAtMs = rawGraceMs > renewsAtMs ? rawGraceMs : renewsAtMs + GRACE_DAYS * DAY_MS;
      const effectiveStatus = computeEffectiveStatus(
        rawStatus,
        planCode,
        renewsAtMs,
        graceEndsAtMs,
        nowMs
      );
      const daysUntilRenewal =
        planCode === "FREE" ? null : Math.ceil((renewsAtMs - nowMs) / DAY_MS);

      return {
        id: doc.id,
        user_id: userId,
        plan_code: planCode,
        billing_cycle: String(s.billingCycle ?? s.billing_cycle ?? "MONTHLY").toUpperCase(),
        status: effectiveStatus,
        raw_status: rawStatus,
        started_at: toIsoOrNull(s.startedAt ?? s.started_at),
        renews_at: toIso(renewsAtMs),
        grace_ends_at: toIso(graceEndsAtMs),
        days_until_renewal: daysUntilRenewal,
        user: userMap.get(userId) ?? null,
        _renewsAtMs: renewsAtMs,
        _sortMs: toEpochMs(s.updatedAt ?? s.updated_at, 0)
      };
    })
    .sort((a, b) => b._sortMs - a._sortMs);

  const summary = {
    total: allSubscriptions.length,
    active: allSubscriptions.filter((s) => s.status === "ACTIVE").length,
    grace: allSubscriptions.filter((s) => s.status === "GRACE").length,
    expired: allSubscriptions.filter(
      (s) => s.status === "EXPIRED" || s.status === "CANCELLED"
    ).length,
    expiringSoon: allSubscriptions.filter(
      (s) =>
        s.plan_code !== "FREE" &&
        s.status === "ACTIVE" &&
        s.days_until_renewal !== null &&
        s.days_until_renewal >= 0 &&
        s.days_until_renewal <= 7
    ).length
  };

  let filtered = allSubscriptions;
  if (statusFilter === "EXPIRING_7D") {
    filtered = filtered.filter(
      (s) =>
        s.plan_code !== "FREE" &&
        s.status === "ACTIVE" &&
        s.days_until_renewal !== null &&
        s.days_until_renewal >= 0 &&
        s.days_until_renewal <= 7
    );
  } else if (statusFilter !== "ALL") {
    filtered = filtered.filter((s) => s.status === statusFilter);
  }

  if (search) {
    filtered = filtered.filter(
      (s) =>
        s.user_id.toLowerCase().includes(search) ||
        s.plan_code.toLowerCase().includes(search) ||
        (s.user?.email.toLowerCase().includes(search) ?? false) ||
        (s.user?.full_name.toLowerCase().includes(search) ?? false)
    );
  }

  return NextResponse.json({
    plans,
    summary,
    subscriptions: filtered
      .slice(0, 200)
      .map(({ _sortMs: _ignoredSort, _renewsAtMs: _ignoredRenews, ...rest }) => rest)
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

  if (kind === "RESET_DEFAULT_PLANS") {
    const batch = guard.db.batch();
    for (const plan of DEFAULT_SUBSCRIPTION_PLANS) {
      batch.set(
        guard.db.collection("subscription_plans").doc(plan.code),
        {
          ...plan,
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
    }
    await batch.commit();

    await writeAdminAuditLog({
      db: guard.db,
      admin: guard.admin,
      action: "SUBSCRIPTION_PLANS_DEFAULTS_SYNCED",
      resourceType: "SUBSCRIPTION_PLAN",
      resourceId: "ALL",
      req,
      metadata: { count: DEFAULT_SUBSCRIPTION_PLANS.length }
    });
    return NextResponse.json({ ok: true });
  }

  if (kind === "UPDATE_PLAN") {
    const code = String(body.code ?? "").trim().toUpperCase();
    const def = getDefaultPlanByCode(code);
    const name = String(body.name ?? def.name).trim() || def.name;
    const monthlyPriceMinor = Number(body.monthlyPriceMinor);
    const annualPriceMinor = Number(body.annualPriceMinor);
    const maxProducts = Number(body.maxProducts);
    const maxBusinesses = Number(body.maxBusinesses);
    const maxBranches = Number(body.maxBranches ?? def.maxBranches);
    const maxStaff = Number(body.maxStaff ?? def.maxStaff);
    const monthlyExportLimit = Number(body.monthlyExportLimit ?? def.monthlyExportLimit);
    const featuresSummary = String(body.featuresSummary ?? "").trim();
    const featureBulkImport = typeof body.featureBulkImport === "boolean" ? body.featureBulkImport : def.featureBulkImport;
    const featureQuotes = typeof body.featureQuotes === "boolean" ? body.featureQuotes : def.featureQuotes;
    const featureWholesale = typeof body.featureWholesale === "boolean" ? body.featureWholesale : def.featureWholesale;
    const featureStarterReports = typeof body.featureStarterReports === "boolean" ? body.featureStarterReports : def.featureStarterReports;
    const featureCashShifts = typeof body.featureCashShifts === "boolean" ? body.featureCashShifts : def.featureCashShifts;
    const featureAutoReorder = typeof body.featureAutoReorder === "boolean" ? body.featureAutoReorder : def.featureAutoReorder;
    const featureDeepAnalytics = typeof body.featureDeepAnalytics === "boolean" ? body.featureDeepAnalytics : def.featureDeepAnalytics;
    const featureBranchTransfers = typeof body.featureBranchTransfers === "boolean" ? body.featureBranchTransfers : def.featureBranchTransfers;
    const featureAuditExport = typeof body.featureAuditExport === "boolean" ? body.featureAuditExport : def.featureAuditExport;

    if (!code || Number.isNaN(monthlyPriceMinor) || Number.isNaN(annualPriceMinor)) {
      return NextResponse.json({ error: "Valid plan code and prices are required." }, { status: 400 });
    }

    await guard.db
      .collection("subscription_plans")
      .doc(code)
      .set(
        {
          code,
          name,
          monthlyPriceMinor: Math.max(0, Math.round(monthlyPriceMinor)),
          annualPriceMinor: Math.max(0, Math.round(annualPriceMinor)),
          maxProducts: Math.round(maxProducts),
          maxBusinesses: Math.max(1, Math.round(maxBusinesses)),
          maxBranches: Number.isNaN(maxBranches) ? def.maxBranches : Math.round(maxBranches),
          maxStaff: Number.isNaN(maxStaff) ? def.maxStaff : Math.round(maxStaff),
          monthlyExportLimit: Number.isNaN(monthlyExportLimit)
            ? def.monthlyExportLimit
            : Math.round(monthlyExportLimit),
          featureBulkImport,
          featureQuotes,
          featureWholesale,
          featureStarterReports,
          featureCashShifts,
          featureAutoReorder,
          featureDeepAnalytics,
          featureBranchTransfers,
          featureAuditExport,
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
      metadata: {
        name,
        monthlyPriceMinor,
        annualPriceMinor,
        maxProducts,
        maxBusinesses,
        maxBranches,
        maxStaff,
        monthlyExportLimit,
        featureBulkImport,
        featureQuotes,
        featureWholesale,
        featureStarterReports,
        featureCashShifts,
        featureAutoReorder,
        featureDeepAnalytics,
        featureBranchTransfers,
        featureAuditExport
      }
    });
    return NextResponse.json({ ok: true });
  }

  if (kind === "UPDATE_SUBSCRIPTION") {
    const subscriptionId = String(body.subscriptionId ?? "").trim();
    const userIdParam = String(body.userId ?? "").trim();
    const planCode = String(body.planCode ?? "").trim().toUpperCase();
    const billingCycle = String(body.billingCycle ?? "").trim().toUpperCase();
    const status = String(body.status ?? "").trim().toUpperCase();
    const extendDays = Number(body.extendDays ?? 0);

    if (!subscriptionId && !userIdParam) {
      return NextResponse.json({ error: "subscriptionId or userId is required." }, { status: 400 });
    }

    const subRef = guard.db
      .collection("subscriptions")
      .doc(subscriptionId || userIdParam);
    const subSnap = await subRef.get();
    const nowMs = Date.now();

    if (!subSnap.exists) {
      const targetUid = userIdParam || subscriptionId;
      const resolvedCycle = billingCycle === "ANNUAL" ? "ANNUAL" : "MONTHLY";
      const days = extendDays > 0 ? extendDays : resolvedCycle === "ANNUAL" ? 365 : 30;
      const renewsAtMs = nowMs + days * DAY_MS;
      const graceEndsAtMs = renewsAtMs + GRACE_DAYS * DAY_MS;
      await subRef.set({
        userId: targetUid,
        planCode: planCode || "FREE",
        billingCycle: resolvedCycle,
        status: status || "ACTIVE",
        startedAt: nowMs,
        renewsAt: renewsAtMs,
        graceEndsAt: graceEndsAtMs,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });

      await writeAdminAuditLog({
        db: guard.db,
        admin: guard.admin,
        action: "CUSTOMER_SUBSCRIPTION_CREATED",
        resourceType: "SUBSCRIPTION",
        resourceId: subRef.id,
        req,
        metadata: { userId: targetUid, planCode, billingCycle: resolvedCycle, status, extendDays }
      });
      return NextResponse.json({ ok: true });
    }

    const existing = subSnap.data() as Record<string, unknown>;
    const currentRenewsMs = toEpochMs(existing.renewsAt ?? existing.renews_at, nowMs);
    const effectiveBase = currentRenewsMs > nowMs ? currentRenewsMs : nowMs;
    const nextRenewsMs =
      extendDays > 0 ? effectiveBase + extendDays * DAY_MS : currentRenewsMs;
    const nextGraceEndsMs = nextRenewsMs + GRACE_DAYS * DAY_MS;

    await subRef.update({
      ...(planCode ? { planCode } : {}),
      ...(billingCycle === "MONTHLY" || billingCycle === "ANNUAL" ? { billingCycle } : {}),
      ...(status ? { status } : {}),
      renewsAt: nextRenewsMs,
      graceEndsAt: nextGraceEndsMs,
      updatedAt: FieldValue.serverTimestamp()
    });

    await writeAdminAuditLog({
      db: guard.db,
      admin: guard.admin,
      action: "CUSTOMER_SUBSCRIPTION_UPDATED",
      resourceType: "SUBSCRIPTION",
      resourceId: subscriptionId,
      req,
      metadata: { planCode, billingCycle, status, extendDays }
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported update kind." }, { status: 400 });
}
