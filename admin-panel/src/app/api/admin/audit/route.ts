import { NextResponse } from "next/server";
import { toEpochMs, toIso } from "@/lib/firebase-admin";
import { requireAdminSession } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "audit:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const actionFilter = (url.searchParams.get("action") ?? "").trim().toLowerCase();

  const [auditSnap, adminsSnap] = await Promise.all([
    guard.db.collection("admin_audit_logs").limit(300).get(),
    guard.db.collection("admin_users").get()
  ]);

  let logs = auditSnap.docs
    .map((doc) => {
      const a = doc.data() as Record<string, unknown>;
      return {
        id: doc.id,
        admin_email: String(a.adminEmail ?? a.admin_email ?? ""),
        admin_role: String(a.adminRole ?? a.admin_role ?? ""),
        action: String(a.action ?? ""),
        resource_type: String(a.resourceType ?? a.resource_type ?? ""),
        resource_id: (a.resourceId ?? a.resource_id ?? null) as string | null,
        ip_address: (a.ipAddress ?? a.ip_address ?? null) as string | null,
        created_at: toIso(a.createdAt ?? a.created_at),
        _sortMs: toEpochMs(a.createdAt ?? a.created_at, 0)
      };
    })
    .sort((a, b) => b._sortMs - a._sortMs);

  if (actionFilter) {
    logs = logs.filter((l) => l.action.toLowerCase().includes(actionFilter));
  }

  const mfaStatus = adminsSnap.docs
    .map((doc) => {
      const u = doc.data() as Record<string, unknown>;
      return {
        id: doc.id,
        email: String(u.email ?? ""),
        full_name: String(u.fullName ?? u.full_name ?? "Admin"),
        role_code: String(u.roleCode ?? u.role_code ?? ""),
        mfa_enabled: Boolean(u.mfaEnabled ?? u.mfa_enabled ?? false),
        is_active: u.isActive !== false && u.is_active !== false
      };
    })
    .sort((a, b) => a.role_code.localeCompare(b.role_code));

  return NextResponse.json({
    logs: logs.slice(0, 200).map(({ _sortMs: _ignored, ...rest }) => rest),
    mfaStatus
  });
}
