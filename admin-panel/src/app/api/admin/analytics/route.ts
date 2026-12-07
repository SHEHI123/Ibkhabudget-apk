import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "revenue:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const period = (url.searchParams.get("period") ?? "MONTHLY").toUpperCase();

  const [paymentsRes, subsRes] = await Promise.all([
    guard.supabase
      .from("subscription_payments")
      .select("plan_code, billing_cycle, amount_minor, provider, verification_status, refund_status, created_at")
      .order("created_at", { ascending: true })
      .limit(5000),
    guard.supabase.from("subscriptions").select("plan_code, status, billing_cycle")
  ]);

  if (paymentsRes.error) return NextResponse.json({ error: paymentsRes.error.message }, { status: 500 });
  if (subsRes.error) return NextResponse.json({ error: subsRes.error.message }, { status: 500 });

  const verified = (paymentsRes.data ?? []).filter(
    (p) => p.verification_status === "VERIFIED" && p.refund_status !== "REFUNDED"
  );
  const refundedMinor = (paymentsRes.data ?? [])
    .filter((p) => p.refund_status === "REFUNDED")
    .reduce((acc, p) => acc + Number(p.amount_minor), 0);

  const now = new Date();
  const series: Array<{ label: string; amountMinor: number; count: number }> = [];

  if (period === "DAILY") {
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400_000);
      const key = d.toISOString().slice(0, 10);
      const rows = verified.filter((p) => p.created_at.startsWith(key));
      series.push({
        label: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
        amountMinor: rows.reduce((a, r) => a + Number(r.amount_minor), 0),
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
        amountMinor: rows.reduce((a, r) => a + Number(r.amount_minor), 0),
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
        amountMinor: rows.reduce((a, r) => a + Number(r.amount_minor), 0),
        count: rows.length
      });
    }
  }

  const byProvider: Record<string, number> = {};
  const byPlan: Record<string, number> = {};
  for (const p of verified) {
    byProvider[p.provider] = (byProvider[p.provider] ?? 0) + Number(p.amount_minor);
    byPlan[p.plan_code] = (byPlan[p.plan_code] ?? 0) + Number(p.amount_minor);
  }

  const subs = subsRes.data ?? [];
  const activeCount = subs.filter((s) => s.status === "ACTIVE" || s.status === "GRACE").length;
  const expiredCount = subs.filter((s) => s.status === "EXPIRED" || s.status === "CANCELLED").length;
  const totalNetRevenueMinor = verified.reduce((a, p) => a + Number(p.amount_minor), 0);

  return NextResponse.json({
    period,
    totalNetRevenueMinor,
    refundedMinor,
    transactionCount: verified.length,
    activeCount,
    expiredCount,
    series,
    byProvider: Object.entries(byProvider).map(([provider, amountMinor]) => ({ provider, amountMinor })),
    byPlan: Object.entries(byPlan).map(([planCode, amountMinor]) => ({ planCode, amountMinor }))
  });
}
