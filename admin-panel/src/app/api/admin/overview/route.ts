import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "overview:read");
  if (!guard.ok) return guard.response;

  const sb = guard.supabase;
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  const [
    usersTotal,
    usersSuspended,
    bizTotal,
    subsRes,
    plansRes,
    paymentsRes,
    ticketsOpenRes,
    errors24hRes,
    backupsRes
  ] = await Promise.all([
    sb.from("users").select("id", { count: "exact", head: true }),
    sb.from("users").select("id", { count: "exact", head: true }).eq("is_suspended", true),
    sb.from("businesses").select("id", { count: "exact", head: true }),
    sb.from("subscriptions").select("plan_code, billing_cycle, status, renews_at"),
    sb.from("subscription_plans").select("code, name, monthly_price_minor, annual_price_minor"),
    sb
      .from("subscription_payments")
      .select("id, user_id, plan_code, billing_cycle, amount_minor, provider, reference, verification_status, refund_status, created_at")
      .order("created_at", { ascending: false })
      .limit(500),
    sb
      .from("support_tickets")
      .select("id", { count: "exact", head: true })
      .in("status", ["OPEN", "IN_PROGRESS", "WAITING_CUSTOMER"]),
    sb
      .from("system_logs")
      .select("id", { count: "exact", head: true })
      .in("level", ["ERROR", "CRITICAL"])
      .gte("created_at", dayAgo),
    sb
      .from("database_backups")
      .select("id, backup_type, status, size_bytes, completed_at")
      .order("started_at", { ascending: false })
      .limit(1)
  ]);

  const subs = subsRes.data ?? [];
  const plans = plansRes.data ?? [];
  const payments = paymentsRes.data ?? [];

  const planLookup = new Map(plans.map((p) => [p.code, p]));
  let activeSubscriptions = 0;
  let expiredSubscriptions = 0;
  let mrrMinor = 0;
  const planDistribution: Record<string, number> = {};

  for (const s of subs) {
    planDistribution[s.plan_code] = (planDistribution[s.plan_code] ?? 0) + 1;
    if (s.status === "ACTIVE" || s.status === "GRACE") {
      activeSubscriptions += 1;
      const plan = planLookup.get(s.plan_code);
      if (plan) {
        mrrMinor +=
          s.billing_cycle === "ANNUAL"
            ? Math.round(Number(plan.annual_price_minor) / 12)
            : Number(plan.monthly_price_minor);
      }
    } else if (s.status === "EXPIRED" || s.status === "CANCELLED") {
      expiredSubscriptions += 1;
    }
  }

  const verifiedPayments = payments.filter(
    (p) => p.verification_status === "VERIFIED" && p.refund_status !== "REFUNDED"
  );
  const totalRevenueMinor = verifiedPayments.reduce((acc, p) => acc + Number(p.amount_minor), 0);
  const monthlyRevenueMinor = verifiedPayments
    .filter((p) => p.created_at >= monthStart)
    .reduce((acc, p) => acc + Number(p.amount_minor), 0);

  // Build 14-day revenue series from verified subscription payments
  const dailySeries: Array<{ label: string; amountMinor: number }> = [];
  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(now.getTime() - offset * 86400_000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    const daySum = verifiedPayments
      .filter((p) => p.created_at.startsWith(key))
      .reduce((acc, p) => acc + Number(p.amount_minor), 0);
    dailySeries.push({ label, amountMinor: daySum });
  }

  const latestBackup = backupsRes.data?.[0] ?? null;

  return NextResponse.json({
    kpis: {
      totalUsers: usersTotal.count ?? 0,
      suspendedUsers: usersSuspended.count ?? 0,
      totalBusinesses: bizTotal.count ?? 0,
      activeSubscriptions,
      expiredSubscriptions,
      mrrMinor,
      arrMinor: mrrMinor * 12,
      monthlyRevenueMinor,
      totalRevenueMinor,
      openTickets: ticketsOpenRes.count ?? 0,
      errorsLast24h: errors24hRes.count ?? 0,
      latestBackup
    },
    planDistribution: Object.entries(planDistribution).map(([code, count]) => ({ code, count })),
    dailySeries,
    recentPayments: payments.slice(0, 8)
  });
}
