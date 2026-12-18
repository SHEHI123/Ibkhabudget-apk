import { NextResponse } from "next/server";
import { toEpochMs, toIso } from "@/lib/firebase-admin";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "revenue:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const period = (url.searchParams.get("period") ?? "MONTHLY").toUpperCase();

  const [paymentsSnap, subsSnap, usersSnap] = await Promise.all([
    guard.db.collection("subscription_payments").limit(5000).get(),
    guard.db.collection("subscriptions").get(),
    guard.db.collection("users").get()
  ]);

  const payments = paymentsSnap.docs
    .map((doc) => {
      const p = doc.data() as Record<string, unknown>;
      return {
        plan_code: String(p.planCode ?? p.plan_code ?? "FREE"),
        billing_cycle: String(p.billingCycle ?? p.billing_cycle ?? "MONTHLY"),
        amount_minor: Number(p.amountMinor ?? p.amount_minor ?? 0),
        provider: String(p.provider ?? "PAYVESSEL"),
        verification_status: String(
          p.verificationStatus ?? p.verification_status ?? "PENDING_WEBHOOK"
        ),
        refund_status: String(p.refundStatus ?? p.refund_status ?? "NONE"),
        created_at: toIso(p.createdAt ?? p.created_at),
        _sortMs: toEpochMs(p.createdAt ?? p.created_at, 0)
      };
    })
    .sort((a, b) => a._sortMs - b._sortMs);

  const verified = payments.filter(
    (p) => p.verification_status === "VERIFIED" && p.refund_status !== "REFUNDED"
  );
  const refundedMinor = payments
    .filter((p) => p.refund_status === "REFUNDED")
    .reduce((acc, p) => acc + p.amount_minor, 0);

  const now = new Date();
  const series: Array<{ label: string; amountMinor: number; count: number }> = [];

  if (period === "DAILY") {
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400_000);
      const key = d.toISOString().slice(0, 10);
      const rows = verified.filter((p) => p.created_at.startsWith(key));
      series.push({
        label: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
        amountMinor: rows.reduce((a, r) => a + r.amount_minor, 0),
        count: rows.length
      });
    }
  } else if (period === "ANNUAL") {
    const yearNow = now.getUTCFullYear();
    for (let y = yearNow - 4; y <= yearNow; y++) {
      const key = String(y);
      const rows = verified.filter((p) => p.created_at.startsWith(key));
      series.push({
        label: key,
        amountMinor: rows.reduce((a, r) => a + r.amount_minor, 0),
        count: rows.length
      });
    }
  } else {
    for (let i = 11; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = d.toISOString().slice(0, 7);
      const rows = verified.filter((p) => p.created_at.startsWith(key));
      series.push({
        label: d.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" }),
        amountMinor: rows.reduce((a, r) => a + r.amount_minor, 0),
        count: rows.length
      });
    }
  }

  const byProvider: Record<string, number> = {};
  const byPlan: Record<string, number> = {};
  for (const p of verified) {
    byProvider[p.provider] = (byProvider[p.provider] ?? 0) + p.amount_minor;
    byPlan[p.plan_code] = (byPlan[p.plan_code] ?? 0) + p.amount_minor;
  }

  const nowMs = now.getTime();
  let activeCount = 0;
  let expiredCount = 0;
  let paidActiveCount = 0;
  let graceCount = 0;
  const byPlanSubscribers: Record<string, number> = {};

  for (const d of subsSnap.docs) {
    const s = d.data() as Record<string, unknown>;
    const planCode = String(s.planCode ?? s.plan_code ?? "FREE").toUpperCase();
    const rawStatus = String(s.status ?? "ACTIVE").toUpperCase();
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
    if (effectiveStatus === "ACTIVE" || effectiveStatus === "GRACE") {
      activeCount += 1;
      byPlanSubscribers[planCode] = (byPlanSubscribers[planCode] ?? 0) + 1;
      if (planCode !== "FREE") {
        if (effectiveStatus === "GRACE") {
          graceCount += 1;
        } else {
          paidActiveCount += 1;
        }
      }
    } else if (effectiveStatus === "EXPIRED" || effectiveStatus === "CANCELLED") {
      expiredCount += 1;
    }
  }
  const totalNetRevenueMinor = verified.reduce((a, p) => a + p.amount_minor, 0);
  const totalUsers = Math.max(usersSnap.size, subsSnap.size);
  const totalPaidStanding = paidActiveCount + graceCount;
  const freeUsersCount = Math.max(0, totalUsers - totalPaidStanding);
  const paidConversionPercent =
    totalUsers > 0 ? Math.round((totalPaidStanding / totalUsers) * 1000) / 10 : 0;
  const arpuMinor = totalPaidStanding > 0 ? Math.round(totalNetRevenueMinor / totalPaidStanding) : 0;

  return NextResponse.json({
    period,
    totalNetRevenueMinor,
    refundedMinor,
    transactionCount: verified.length,
    activeCount,
    expiredCount,
    totalUsers,
    paidActiveCount,
    graceCount,
    freeUsersCount,
    paidConversionPercent,
    arpuMinor,
    series,
    byProvider: Object.entries(byProvider).map(([provider, amountMinor]) => ({
      provider,
      amountMinor
    })),
    byPlan: Object.entries(byPlan).map(([planCode, amountMinor]) => ({
      planCode,
      amountMinor
    })),
    byPlanSubscribers: Object.entries(byPlanSubscribers).map(([planCode, count]) => ({
      planCode,
      count
    }))
  });
}
