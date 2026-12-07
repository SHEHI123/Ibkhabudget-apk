import { NextResponse } from "next/server";
import {
  requireAdminSession,
  signSessionToken,
  verifyTotpCode,
  writeAdminAuditLog
} from "@/lib/security";

export async function POST(req: Request) {
  const guard = await requireAdminSession(req, undefined, { allowPendingMfa: true });
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const code = String(body.code ?? "").trim();
  if (!/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: "Enter the 6-digit authenticator code." }, { status: 400 });
  }

  const { data: row, error } = await guard.supabase
    .from("admin_users")
    .select("mfa_secret, mfa_enabled")
    .eq("id", guard.admin.id)
    .single();

  if (error || !row?.mfa_secret) {
    return NextResponse.json({ error: "MFA enrollment secret not initialized." }, { status: 400 });
  }

  if (!verifyTotpCode(row.mfa_secret, code)) {
    await guard.supabase.from("system_logs").insert({
      level: "WARN",
      service: "AUTH",
      message: `Invalid MFA TOTP attempt by ${guard.admin.email}`
    });
    return NextResponse.json({ error: "Invalid or expired 6-digit MFA code." }, { status: 401 });
  }

  const nowIso = new Date().toISOString();
  await guard.supabase
    .from("admin_users")
    .update({
      mfa_enabled: true,
      mfa_verified_at: nowIso,
      last_login_at: nowIso,
      updated_at: nowIso
    })
    .eq("id", guard.admin.id);

  await writeAdminAuditLog({
    supabase: guard.supabase,
    admin: guard.admin,
    action: row.mfa_enabled ? "ADMIN_MFA_VERIFIED" : "ADMIN_MFA_ENROLLED_AND_VERIFIED",
    resourceType: "SESSION",
    resourceId: guard.admin.id,
    req
  });

  const fullToken = signSessionToken({
    sub: guard.admin.id,
    email: guard.admin.email,
    roleCode: guard.admin.roleCode,
    mfaVerified: true
  });

  return NextResponse.json({
    token: fullToken,
    admin: {
      ...guard.admin,
      mfaEnabled: true,
      mfaVerified: true,
      lastLoginAt: nowIso
    }
  });
}
