import { NextResponse } from "next/server";
import {
  buildOtpAuthUri,
  generateTotpSecret,
  hashPassword,
  requireAdminSession,
  writeAdminAuditLog
} from "@/lib/security";
import { AdminRoleCode, PRIVILEGED_MFA_ROLES, ROLE_META, ROLE_PERMISSIONS } from "@/lib/types";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "admins:read");
  if (!guard.ok) return guard.response;

  const { data, error } = await guard.supabase
    .from("admin_users")
    .select("id, email, full_name, role_code, mfa_enabled, mfa_verified_at, is_active, last_login_at, created_at")
    .order("created_at", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    items: data ?? [],
    roles: Object.entries(ROLE_META).map(([code, meta]) => ({
      code,
      ...meta,
      permissions: ROLE_PERMISSIONS[code as AdminRoleCode]
    }))
  });
}

export async function POST(req: Request) {
  const guard = await requireAdminSession(req, "admins:manage");
  if (!guard.ok) return guard.response;

  if (guard.admin.roleCode !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "Only the Super Admin can create or manage administrator accounts." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const fullName = String(body.fullName ?? "").trim();
  const roleCode = String(body.roleCode ?? "").trim().toUpperCase() as AdminRoleCode;
  const password = String(body.password ?? "");

  if (!fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Valid name and email are required." }, { status: 400 });
  }
  if (!(roleCode in ROLE_META)) {
    return NextResponse.json({ error: `Invalid role: ${roleCode}` }, { status: 400 });
  }
  if (password.length < 10) {
    return NextResponse.json({ error: "Initial admin password must be at least 10 characters." }, { status: 400 });
  }

  const requiresMfa = PRIVILEGED_MFA_ROLES.has(roleCode);
  const mfaSecret = requiresMfa ? generateTotpSecret() : null;

  const { data: created, error } = await guard.supabase
    .from("admin_users")
    .insert({
      email,
      full_name: fullName,
      role_code: roleCode,
      password_hash: hashPassword(password),
      mfa_enabled: false,
      mfa_secret: mfaSecret,
      is_active: true,
      created_by: guard.admin.id
    })
    .select("id, email, full_name, role_code, mfa_enabled, is_active, created_at")
    .single();

  if (error || !created) {
    return NextResponse.json({ error: error?.message ?? "Failed to create admin" }, { status: 500 });
  }

  await writeAdminAuditLog({
    supabase: guard.supabase,
    admin: guard.admin,
    action: "ADMIN_ACCOUNT_CREATED",
    resourceType: "ADMIN_USER",
    resourceId: created.id,
    req,
    metadata: { email, roleCode, requiresMfa }
  });

  return NextResponse.json({
    item: created,
    ...(mfaSecret
      ? {
          otpAuthUri: buildOtpAuthUri(email, mfaSecret),
          manualSecret: mfaSecret
        }
      : {})
  });
}

export async function PATCH(req: Request) {
  const guard = await requireAdminSession(req, "admins:manage");
  if (!guard.ok) return guard.response;

  if (guard.admin.roleCode !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "Only the Super Admin can modify privileged administrator permissions." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const adminId = String(body.adminId ?? "").trim();
  const action = String(body.action ?? "").trim().toUpperCase();
  if (!adminId || !action) {
    return NextResponse.json({ error: "adminId and action are required." }, { status: 400 });
  }

  if (adminId === guard.admin.id && action === "TOGGLE_ACTIVE") {
    return NextResponse.json(
      { error: "Super Admin cannot deactivate their own active session." },
      { status: 400 }
    );
  }

  if (action === "CHANGE_ROLE") {
    const roleCode = String(body.roleCode ?? "").trim().toUpperCase() as AdminRoleCode;
    if (!(roleCode in ROLE_META)) {
      return NextResponse.json({ error: "Invalid administrator role." }, { status: 400 });
    }
    const { error } = await guard.supabase
      .from("admin_users")
      .update({ role_code: roleCode, updated_at: new Date().toISOString() })
      .eq("id", adminId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await writeAdminAuditLog({
      supabase: guard.supabase,
      admin: guard.admin,
      action: "ADMIN_ROLE_UPDATED",
      resourceType: "ADMIN_USER",
      resourceId: adminId,
      req,
      metadata: { roleCode }
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "TOGGLE_ACTIVE") {
    const isActive = Boolean(body.isActive);
    const { error } = await guard.supabase
      .from("admin_users")
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq("id", adminId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await writeAdminAuditLog({
      supabase: guard.supabase,
      admin: guard.admin,
      action: isActive ? "ADMIN_ACTIVATED" : "ADMIN_DEACTIVATED",
      resourceType: "ADMIN_USER",
      resourceId: adminId,
      req
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "RESET_MFA") {
    const newSecret = generateTotpSecret();
    const { data: target, error } = await guard.supabase
      .from("admin_users")
      .update({
        mfa_enabled: false,
        mfa_secret: newSecret,
        mfa_verified_at: null,
        updated_at: new Date().toISOString()
      })
      .eq("id", adminId)
      .select("email")
      .single();

    if (error || !target) return NextResponse.json({ error: error?.message ?? "Not found" }, { status: 500 });

    await writeAdminAuditLog({
      supabase: guard.supabase,
      admin: guard.admin,
      action: "ADMIN_MFA_RESET",
      resourceType: "ADMIN_USER",
      resourceId: adminId,
      req
    });
    return NextResponse.json({
      ok: true,
      otpAuthUri: buildOtpAuthUri(target.email, newSecret),
      manualSecret: newSecret
    });
  }

  return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
}
