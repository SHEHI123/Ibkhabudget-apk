import { NextResponse } from "next/server";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "users:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const search = (url.searchParams.get("search") ?? "").trim();
  const status = (url.searchParams.get("status") ?? "ALL").toUpperCase();
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") ?? 15)));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = guard.supabase
    .from("users")
    .select("id, full_name, email, phone, email_verified, is_suspended, created_at, updated_at", {
      count: "exact"
    });

  if (search) {
    const escaped = search.replace(/[%_,()]/g, "");
    query = query.or(`full_name.ilike.%${escaped}%,email.ilike.%${escaped}%,phone.ilike.%${escaped}%`);
  }
  if (status === "SUSPENDED") query = query.eq("is_suspended", true);
  if (status === "ACTIVE") query = query.eq("is_suspended", false);
  if (status === "VERIFIED") query = query.eq("email_verified", true);
  if (status === "UNVERIFIED") query = query.eq("email_verified", false);

  const { data: users, count, error } = await query
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const userIds = (users ?? []).map((u) => u.id);
  const [bizRes, subsRes] =
    userIds.length > 0
      ? await Promise.all([
          guard.supabase
            .from("businesses")
            .select("id, owner_user_id, name, category, country, currency_code")
            .in("owner_user_id", userIds),
          guard.supabase
            .from("subscriptions")
            .select("user_id, plan_code, status, renews_at")
            .in("user_id", userIds)
        ])
      : [{ data: [] }, { data: [] }];

  const bizByOwner = new Map<string, typeof bizRes.data>();
  for (const b of bizRes.data ?? []) {
    const arr = bizByOwner.get(b.owner_user_id) ?? [];
    arr.push(b);
    bizByOwner.set(b.owner_user_id, arr);
  }
  const subByUser = new Map((subsRes.data ?? []).map((s) => [s.user_id, s]));

  const items = (users ?? []).map((u) => ({
    ...u,
    businesses: bizByOwner.get(u.id) ?? [],
    subscription: subByUser.get(u.id) ?? null
  }));

  return NextResponse.json({ items, total: count ?? 0, page, pageSize });
}

export async function PATCH(req: Request) {
  const guard = await requireAdminSession(req, "users:write");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const userId = String(body.userId ?? "").trim();
  const action = String(body.action ?? "").trim().toUpperCase();
  const reason = String(body.reason ?? "").trim();

  if (!userId || !action) {
    return NextResponse.json({ error: "userId and action are required." }, { status: 400 });
  }

  if (action === "SUSPEND" || action === "ACTIVATE") {
    const suspend = action === "SUSPEND";
    const { error } = await guard.supabase
      .from("users")
      .update({ is_suspended: suspend, updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await writeAdminAuditLog({
      supabase: guard.supabase,
      admin: guard.admin,
      action: suspend ? "USER_SUSPENDED" : "USER_REACTIVATED",
      resourceType: "USER",
      resourceId: userId,
      justification: reason,
      req
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "VERIFY_EMAIL") {
    const { error } = await guard.supabase
      .from("users")
      .update({ email_verified: true, updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await writeAdminAuditLog({
      supabase: guard.supabase,
      admin: guard.admin,
      action: "USER_EMAIL_VERIFIED",
      resourceType: "USER",
      resourceId: userId,
      justification: reason,
      req
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "REVOKE_SESSIONS") {
    const { error } = await guard.supabase.auth.admin.signOut(userId);
    if (error) {
      // Non-fatal if user registered locally before syncing to Supabase Auth
      return NextResponse.json({ ok: true, warning: error.message });
    }
    await writeAdminAuditLog({
      supabase: guard.supabase,
      admin: guard.admin,
      action: "USER_SESSIONS_REVOKED",
      resourceType: "USER",
      resourceId: userId,
      justification: reason,
      req
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: `Unsupported user action: ${action}` }, { status: 400 });
}
