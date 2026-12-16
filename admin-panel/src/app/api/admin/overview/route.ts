import { NextResponse } from "next/server";
import { ensureCoreSeedData, toEpochMs, toIso, toIsoOrNull } from "@/lib/firebase-admin";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "overview:read");
  if (!guard.ok) return guard.response;

  const db = guard.db;
  await ensureCoreSeedData(db);

  const now = new Date();
  const monthStartIso = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const dayAgoMs = now.getTime() - 24 * 60 * 60 * 1000;
  const fifteenMinAgoMs = now.getTime() - 15 * 60 * 1000;
  const todayUtcKey = now.toISOString().slice(0, 10);
  const sevenDaysAgoUtcKey = new Date(now.getTime() - 6 * 86400_000).toISOString().slice(0, 10);

  const [
    usersSnap,
    bizTotalSnap,
    subsSnap,
    plansSnap,
    paymentsSnap,
    ticketsOpenSnap,
    logsSnap,
    backupsSnap,
    salesCountSnap,
    purchasesCountSnap,
    expensesCountSnap,
    subPaymentsCountSnap,
    visitsTotalSnap,
    visitsTodaySnap,
    visits7dSnap
  ] = await Promise.all([
    db.collection("users").get(),
    db.collection("businesses").count().get(),
    db.collection("subscriptions").get(),
    db.collection("subscription_plans").get(),
    db.collection("subscription_payments").limit(500).get(),
    db
      .collection("support_tickets")
      .where("status", "in", ["OPEN", "IN_PROGRESS", "WAITING_CUSTOMER"])
      .count()
      .get(),
    db.collection("system_logs").where("level", "in", ["ERROR", "CRITICAL"]).limit(500).get(),
    db.collection("database_backups").limit(50).get(),
    db.collection("sales").count().get(),
    db.collection("purchases").count().get(),
    db.collection("expenses").count().get(),
    db.collection("subscription_payments").count().get(),
    db.collection("website_visits").count().get(),
    db.collection("website_visits").where("dateKey", "==", todayUtcKey).count().get(),
    db.collection("website_visits").where("dateKey", ">=", sevenDaysAgoUtcKey).count().get()
  ]);

  let suspendedUsers = 0;
  let activeUsers24h = 0;
  let onlineUsersNow = 0;
  for (const doc of usersSnap.docs) {
    const u = doc.data() as Record<string, unknown>;
    const isSuspended = Boolean(u.suspended ?? u.is_suspended ?? false);
    if (isSuspended) {
      suspendedUsers += 1;
      continue;
    }
    const lastActivityMs = Math.max(
      toEpochMs(u.lastSeenAt ?? u.last_seen_at, 0),
      toEpochMs(u.lastLoginAt ?? u.last_login_at, 0),
      toEpochMs(u.updatedAt ?? u.updated_at, 0)
    );
    if (lastActivityMs >= dayAgoMs) activeUsers24h += 1;
    if (lastActivityMs >= fifteenMinAgoMs) onlineUsersNow += 1;
  }

  const salesCount = salesCountSnap.data().count;
  const purchasesCount = purchasesCountSnap.data().count;
  const expensesCount = expensesCountSnap.data().count;
  const subscriptionPaymentsCount = subPaymentsCountSnap.data().count;
  const totalTransactions = salesCount + purchasesCount + expensesCount + subscriptionPaymentsCount;

  const plans = plansSnap.docs.map((d) => {
    const raw = d.data() as Record<string, unknown>;
    return {
      code: String(raw.code ?? d.id),
      monthly_price_minor: Number(raw.monthlyPriceMinor ?? raw.monthly_price_minor ?? 0),
      annual_price_minor: Number(raw.annualPriceMinor ?? raw.annual_price_minor ?? 0)
    };
  });
  const planLookup = new Map(plans.map((p) => [p.code, p]));

  let activeSubscriptions = 0;
  let expiredSubscriptions = 0;
  let mrrMinor = 0;
  const planDistribution: Record<string, number> = {};
  const nowMs = now.getTime();

  for (const doc of subsSnap.docs) {
    const s = doc.data() as Record<string, unknown>;
    const planCode = String(s.planCode ?? s.plan_code ?? "FREE").toUpperCase();
    const rawStatus = String(s.status ?? "ACTIVE").toUpperCase();
    const billingCycle = String(s.billingCycle ?? s.billing_cycle ?? "MONTHLY").toUpperCase();
    const renewsAtMs = toEpochMs(s.renewsAt ?? s.renews_at, nowMs + 365 * 86400_000);
    const rawGraceMs = toEpochMs(s.graceEndsAt ?? s.grace_ends_at, 0);
    const graceEndsAtMs = rawGraceMs > renewsAtMs ? rawGraceMs : renewsAtMs + 5 * 86400_000;

    let effectiveStatus = rawStatus;
    if (planCode === "FREE") {
      effectiveStatus = rawStatus === "CANCELLED" ? "CANCELLED" : "ACTIVE";
    } else if (rawStatus !== "EXPIRED" && rawStatus !== "CANCELLED") {
      if (rawStatus === "GRACE") {
        effectiveStatus = nowMs > graceEndsAtMs ? "EXPIRED" : "GRACE";
      } else {
        effectiveStatus =
          nowMs <= renewsAtMs ? "ACTIVE" : nowMs <= graceEndsAtMs ? "GRACE" : "EXPIRED";
      }
    }

    const effectivePlanCode =
      planCode !== "FREE" && (effectiveStatus === "EXPIRED" || effectiveStatus === "CANCELLED")
        ? "FREE"
        : planCode;

    planDistribution[effectivePlanCode] = (planDistribution[effectivePlanCode] ?? 0) + 1;
    if (effectiveStatus === "ACTIVE" || effectiveStatus === "GRACE") {
      activeSubscriptions += 1;
      const plan = planLookup.get(planCode);
      if (plan) {
        mrrMinor +=
          billingCycle === "ANNUAL"
            ? Math.round(plan.annual_price_minor / 12)
            : plan.monthly_price_minor;
      }
    } else if (effectiveStatus === "EXPIRED" || effectiveStatus === "CANCELLED") {
      expiredSubscriptions += 1;
    }
  }

  const payments = paymentsSnap.docs
    .map((doc) => {
      const p = doc.data() as Record<string, unknown>;
      const createdAtIso = toIso(p.createdAt ?? p.created_at);
      return {
        id: doc.id,
        reference: String(p.reference ?? ""),
        plan_code: String(p.planCode ?? p.plan_code ?? "FREE"),
        provider: String(p.provider ?? "PAYVESSEL"),
        amount_minor: Number(p.amountMinor ?? p.amount_minor ?? 0),
        verification_status: String(p.verificationStatus ?? p.verification_status ?? "PENDING_WEBHOOK"),
        refund_status: String(p.refundStatus ?? p.refund_status ?? "NONE"),
        created_at: createdAtIso,
        _sortMs: toEpochMs(p.createdAt ?? p.created_at, 0)
      };
    })
    .sort((a, b) => b._sortMs - a._sortMs);

  const verifiedPayments = payments.filter(
    (p) => p.verification_status === "VERIFIED" && p.refund_status !== "REFUNDED"
  );
  const totalRevenueMinor = verifiedPayments.reduce((acc, p) => acc + p.amount_minor, 0);
  const monthlyRevenueMinor = verifiedPayments
    .filter((p) => p.created_at >= monthStartIso)
    .reduce((acc, p) => acc + p.amount_minor, 0);

  const dailySeries: Array<{ label: string; amountMinor: number }> = [];
  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(now.getTime() - offset * 86400_000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    const daySum = verifiedPayments
      .filter((p) => p.created_at.startsWith(key))
      .reduce((acc, p) => acc + p.amount_minor, 0);
    dailySeries.push({ label, amountMinor: daySum });
  }

  const errorsLast24h = logsSnap.docs.filter((d) => {
    const raw = d.data() as Record<string, unknown>;
    return toEpochMs(raw.createdAt ?? raw.created_at, 0) >= dayAgoMs;
  }).length;

  const sortedBackups = backupsSnap.docs
    .map((d) => {
      const raw = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        backup_type: String(raw.backupType ?? raw.backup_type ?? "MANUAL_VERIFICATION"),
        status: String(raw.status ?? "COMPLETED"),
        size_bytes: Number(raw.sizeBytes ?? raw.size_bytes ?? 0),
        completed_at: toIsoOrNull(raw.completedAt ?? raw.completed_at),
        _sortMs: toEpochMs(raw.startedAt ?? raw.started_at ?? raw.createdAt, 0)
      };
    })
    .sort((a, b) => b._sortMs - a._sortMs);

  const latestBackup = sortedBackups[0]
    ? {
        id: sortedBackups[0].id,
        backup_type: sortedBackups[0].backup_type,
        status: sortedBackups[0].status,
        size_bytes: sortedBackups[0].size_bytes,
        completed_at: sortedBackups[0].completed_at
      }
    : null;

  return NextResponse.json({
    kpis: {
      totalUsers: usersSnap.size,
      suspendedUsers,
      activeUsers24h,
      onlineUsersNow,
      totalBusinesses: bizTotalSnap.data().count,
      totalTransactions,
      transactionBreakdown: {
        sales: salesCount,
        purchases: purchasesCount,
        expenses: expensesCount,
        subscriptions: subscriptionPaymentsCount
      },
      totalVisits: visitsTotalSnap.data().count,
      visitsToday: visitsTodaySnap.data().count,
      visitsLast7d: visits7dSnap.data().count,
      activeSubscriptions,
      expiredSubscriptions,
      mrrMinor,
      arrMinor: mrrMinor * 12,
      monthlyRevenueMinor,
      totalRevenueMinor,
      openTickets: ticketsOpenSnap.data().count,
      errorsLast24h,
      latestBackup
    },
    planDistribution: Object.entries(planDistribution).map(([code, count]) => ({ code, count })),
    dailySeries,
    recentPayments: payments.slice(0, 8).map(({ _sortMs: _ignored, ...rest }) => rest)
  });
}
