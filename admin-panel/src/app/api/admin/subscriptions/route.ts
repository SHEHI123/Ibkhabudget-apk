import { NextResponse } from "next/server";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "subscriptions:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const statusFilter = (url.searchParams.get("status") ?? "ALL").toUpperCase();

  const [plansRes, subsRes] = await Promise.all([
    guard.supabase
      .from("subscription_plans")
      .select("*")
      .order("monthly_price_minor", { ascending: true }),
    (() => {
      let q = guard.supabase
        .from("subscriptions")
        .select("id, user_id, plan_code, billing_cycle, status, started_at, renews_at, grace_ends_at, updated_at")
        .order("updated_at", { ascending: false })
        .limit(200);
      if (statusFilter !== "ALL") q = q.eq("status", statusFilter);
      return q;
    })()
  ]);

  if (plansRes.error) return NextResponse.json({ error: plansRes.error.message }, { status: 500 });
  if (subsRes.error) return NextResponse.json({ error: subsRes.error.message }, { status: 500 });

  const userIds = [...new Set((subsRes.data ?? []).map((s) => s.user_id))];
  const usersRes =
    userIds.length > 0
      ? await guard.supabase
          .from("users")
          .select("id, full_name, email")
          .in("id", userIds)
      : { data: [] };

  const userMap = new Map((usersRes.data ?? []).map((u) => [u.id, u]));
  const subscriptions = (subsRes.data ?? []).map((s) => ({
    ...s,
    user: userMap.get(s.user_id) ?? null
  }));

  return NextResponse.json({
    plans: plansRes.data ?? [],
    subscriptions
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

    const { error } = await guard.supabase
      .from("subscription_plans")
      .update({
        monthly_price_minor: Math.max(0, Math.round(monthlyPriceMinor)),
        annual_price_minor: Math.max(0, Math.round(annualPriceMinor)),
        max_products: Math.round(maxProducts),
        max_businesses: Math.max(1, Math.round(maxBusinesses)),
        features_summary: featuresSummary
      })
      .eq("code", code);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await writeAdminAuditLog({
      supabase: guard.supabase,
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

    const { data: existing, error: fetchErr } = await guard.supabase
      .from("subscriptions")
      .select("*")
      .eq("id", subscriptionId)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Subscription not found." }, { status: 404 });
    }

    const baseDate = new Date(existing.renews_at || Date.now());
    const effectiveBase = baseDate.getTime() > Date.now() ? baseDate.getTime() : Date.now();
    const nextRenewsAt =
      extendDays > 0
        ? new Date(effectiveBase + extendDays * 86400_000).toISOString()
        : existing.renews_at;

    const { error: updErr } = await guard.supabase
      .from("subscriptions")
      .update({
        ...(planCode ? { plan_code: planCode } : {}),
        ...(status ? { status } : {}),
        renews_at: nextRenewsAt,
        updated_at: new Date().toISOString()
      })
      .eq("id", subscriptionId);

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

    await writeAdminAuditLog({
      supabase: guard.supabase,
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
