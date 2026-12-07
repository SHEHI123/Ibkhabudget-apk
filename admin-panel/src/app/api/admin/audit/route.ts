import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "audit:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const actionFilter = (url.searchParams.get("action") ?? "").trim();

  let auditQuery = guard.supabase
    .from("admin_audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (actionFilter) {
    const escaped = actionFilter.replace(/[%_,()]/g, "");
    auditQuery = auditQuery.ilike("action", `%${escaped}%`);
  }

  const [auditRes, mfaRes] = await Promise.all([
    auditQuery,
    guard.supabase
      .from("admin_users")
      .select("id, email, full_name, role_code, mfa_enabled, mfa_verified_at, is_active")
      .order("role_code", { ascending: true })
  ]);

  if (auditRes.error) return NextResponse.json({ error: auditRes.error.message }, { status: 500 });

  return NextResponse.json({
    logs: auditRes.data ?? [],
    mfaStatus: mfaRes.data ?? []
  });
}
