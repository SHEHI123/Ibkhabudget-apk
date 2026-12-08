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

  const [
    usersTotalSnap,
    usersSuspendedSnap,
    bizTotalSnap,
    subsSnap,
    plansSnap,
    paymentsSnap,
    ticketsOpenSnap,
    logsSnap,
    backupsSnap
  ] = await Promise.all([
    db.collection("users").count().get(),
    db.collection("users").where("suspended", "==", true).count().get(),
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
    db.collection("database_backups").limit(50).get()
  ]);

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

  for (const doc of subsSnap.docs) {
    const s = doc.data() as Record<string, unknown>;
    const planCode = String(s.planCode ?? s.plan_code ?? "FREE");
    const status = String(s.status ?? "ACTIVE");
    const billingCycle = String(s.billingCycle ?? s.billing_cycle ?? "MONTHLY");

    planDistribution[planCode] = (planDistribution[planCode] ?? 0) + 1;
    if (status === "ACTIVE" || status === "GRACE") {
      activeSubscriptions += 1;
      const plan = planLookup.get(planCode);
      if (plan) {
        mrrMinor +=
          billingCycle === "ANNUAL"
            ? Math.round(plan.annual_price_minor / 12)
            : plan.monthly_price_minor;
      }
    } else if (status === "EXPIRED" || status === "CANCELLED") {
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
        provider: String(p.provider ?? "PAYSTACK"),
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
      totalUsers: usersTotalSnap.data().count,
      suspendedUsers: usersSuspendedSnap.data().count,
      totalBusinesses: bizTotalSnap.data().count,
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
