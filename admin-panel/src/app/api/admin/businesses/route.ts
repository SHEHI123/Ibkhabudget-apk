import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "businesses:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const search = (url.searchParams.get("search") ?? "").trim();
  const category = (url.searchParams.get("category") ?? "ALL").trim();
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") ?? 15)));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  // Strictly reads business registration & subscription metadata — NEVER private sales/debts/stock
  let query = guard.supabase
    .from("businesses")
    .select(
      "id, owner_user_id, name, category, owner_name, phone, email, address, country, currency_code, tax_rate_percent, tax_enabled, opening_date, created_at",
      { count: "exact" }
    );

  if (search) {
    const escaped = search.replace(/[%_,()]/g, "");
    query = query.or(`name.ilike.%${escaped}%,owner_name.ilike.%${escaped}%,email.ilike.%${escaped}%`);
  }
  if (category !== "ALL") {
    query = query.eq("category", category);
  }

  const { data: businesses, count, error } = await query
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const bizIds = (businesses ?? []).map((b) => b.id);
  const ownerIds = [...new Set((businesses ?? []).map((b) => b.owner_user_id))];

  const [subsRes, branchesRes, membersRes, grantsRes] = await Promise.all([
    ownerIds.length > 0
      ? guard.supabase
          .from("subscriptions")
          .select("user_id, plan_code, billing_cycle, status, renews_at")
          .in("user_id", ownerIds)
      : Promise.resolve({ data: [] }),
    bizIds.length > 0
      ? guard.supabase.from("branches").select("business_id").in("business_id", bizIds)
      : Promise.resolve({ data: [] }),
    bizIds.length > 0
      ? guard.supabase.from("business_members").select("business_id").in("business_id", bizIds)
      : Promise.resolve({ data: [] }),
    bizIds.length > 0
      ? guard.supabase
          .from("controlled_support_access_grants")
          .select("id, business_id, admin_user_id, scope, justification, approved_by_owner, approved_by_super_admin_id, expires_at, revoked_at")
          .in("business_id", bizIds)
          .is("revoked_at", null)
          .gt("expires_at", new Date().toISOString())
      : Promise.resolve({ data: [] })
  ]);

  const subByOwner = new Map((subsRes.data ?? []).map((s) => [s.user_id, s]));
  const branchCountByBiz = new Map<string, number>();
  for (const br of branchesRes.data ?? []) {
    branchCountByBiz.set(br.business_id, (branchCountByBiz.get(br.business_id) ?? 0) + 1);
  }
  const memberCountByBiz = new Map<string, number>();
  for (const m of membersRes.data ?? []) {
    memberCountByBiz.set(m.business_id, (memberCountByBiz.get(m.business_id) ?? 0) + 1);
  }
  const activeGrantsByBiz = new Map<string, typeof grantsRes.data>();
  for (const g of grantsRes.data ?? []) {
    const arr = activeGrantsByBiz.get(g.business_id) ?? [];
    arr.push(g);
    activeGrantsByBiz.set(g.business_id, arr);
  }

  const items = (businesses ?? []).map((b) => ({
    ...b,
    subscription: subByOwner.get(b.owner_user_id) ?? null,
    branch_count: branchCountByBiz.get(b.id) ?? 0,
    staff_count: memberCountByBiz.get(b.id) ?? 0,
    active_support_grants: activeGrantsByBiz.get(b.id) ?? []
  }));

  return NextResponse.json({ items, total: count ?? 0, page, pageSize });
}
