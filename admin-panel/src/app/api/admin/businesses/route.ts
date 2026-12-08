import { NextResponse } from "next/server";
import { toEpochMs, toIso } from "@/lib/firebase-admin";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "businesses:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();
  const category = (url.searchParams.get("category") ?? "ALL").trim();
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") ?? 15)));

  // Strictly reads business registration & subscription metadata — NEVER private sales/debts/stock
  const [bizSnap, subsSnap, branchesSnap, membersSnap, grantsSnap] = await Promise.all([
    guard.db.collection("businesses").get(),
    guard.db.collection("subscriptions").get(),
    guard.db.collection("branches").get(),
    guard.db.collection("business_members").get(),
    guard.db.collection("controlled_support_access_grants").get()
  ]);

  const subByOwner = new Map<
    string,
    { plan_code: string; billing_cycle: string; status: string; renews_at: string }
  >();
  for (const doc of subsSnap.docs) {
    const s = doc.data() as Record<string, unknown>;
    const uid = String(s.userId ?? s.user_id ?? doc.id);
    if (!uid) continue;
    subByOwner.set(uid, {
      plan_code: String(s.planCode ?? s.plan_code ?? "FREE"),
      billing_cycle: String(s.billingCycle ?? s.billing_cycle ?? "MONTHLY"),
      status: String(s.status ?? "ACTIVE"),
      renews_at: toIso(s.renewsAt ?? s.renews_at)
    });
  }

  const branchCountByBiz = new Map<string, number>();
  for (const doc of branchesSnap.docs) {
    const bId = String(doc.get("businessId") ?? doc.get("business_id") ?? "");
    if (bId) branchCountByBiz.set(bId, (branchCountByBiz.get(bId) ?? 0) + 1);
  }

  const memberCountByBiz = new Map<string, number>();
  for (const doc of membersSnap.docs) {
    const bId = String(doc.get("businessId") ?? doc.get("business_id") ?? "");
    if (bId) memberCountByBiz.set(bId, (memberCountByBiz.get(bId) ?? 0) + 1);
  }

  const nowMs = Date.now();
  const activeGrantsByBiz = new Map<
    string,
    Array<{
      id: string;
      scope: string;
      justification: string;
      approved_by_owner: boolean;
      approved_by_super_admin_id: string | null;
      expires_at: string;
    }>
  >();

  for (const doc of grantsSnap.docs) {
    const g = doc.data() as Record<string, unknown>;
    if (g.revokedAt || g.revoked_at) continue;
    const expiresMs = toEpochMs(g.expiresAt ?? g.expires_at, 0);
    if (expiresMs <= nowMs) continue;
    const bId = String(g.businessId ?? g.business_id ?? "");
    if (!bId) continue;
    const arr = activeGrantsByBiz.get(bId) ?? [];
    arr.push({
      id: doc.id,
      scope: String(g.scope ?? "DIAGNOSTIC_SUMMARY"),
      justification: String(g.justification ?? ""),
      approved_by_owner: Boolean(g.approvedByOwner ?? g.approved_by_owner ?? false),
      approved_by_super_admin_id:
        (g.approvedBySuperAdminId ?? g.approved_by_super_admin_id ?? null) as string | null,
      expires_at: toIso(g.expiresAt ?? g.expires_at)
    });
    activeGrantsByBiz.set(bId, arr);
  }

  let mapped = bizSnap.docs
    .map((doc) => {
      const b = doc.data() as Record<string, unknown>;
      const ownerId = String(b.ownerUserId ?? b.owner_user_id ?? "");
      return {
        id: doc.id,
        owner_user_id: ownerId,
        name: String(b.name ?? ""),
        category: String(b.category ?? "General"),
        owner_name: String(b.ownerName ?? b.owner_name ?? "Owner"),
        phone: String(b.phone ?? ""),
        email: String(b.email ?? ""),
        country: String(b.country ?? "Nigeria"),
        currency_code: String(b.currencyCode ?? b.currency_code ?? "NGN"),
        tax_enabled: Boolean(b.taxEnabled ?? b.tax_enabled ?? false),
        tax_rate_percent: Number(b.taxRatePercent ?? b.tax_rate_percent ?? 0),
        created_at: toIso(b.createdAt ?? b.created_at),
        branch_count: branchCountByBiz.get(doc.id) ?? 0,
        staff_count: memberCountByBiz.get(doc.id) ?? 0,
        subscription: subByOwner.get(ownerId) ?? null,
        active_support_grants: activeGrantsByBiz.get(doc.id) ?? [],
        _sortMs: toEpochMs(b.createdAt ?? b.created_at, 0)
      };
    })
    .sort((a, b) => b._sortMs - a._sortMs);

  if (search) {
    mapped = mapped.filter(
      (b) =>
        b.name.toLowerCase().includes(search) ||
        b.owner_name.toLowerCase().includes(search) ||
        b.email.toLowerCase().includes(search)
    );
  }
  if (category !== "ALL") {
    mapped = mapped.filter((b) => b.category === category);
  }

  const total = mapped.length;
  const from = (page - 1) * pageSize;
  const items = mapped
    .slice(from, from + pageSize)
    .map(({ _sortMs: _ignored, ...rest }) => rest);

  return NextResponse.json({ items, total, page, pageSize });
}
