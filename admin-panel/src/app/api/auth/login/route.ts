import { NextResponse } from "next/server";
import {
  buildOtpAuthUri,
  generateTotpSecret,
  signSessionToken,
  verifyPassword,
  writeAdminAuditLog
} from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { AdminRoleCode, PRIVILEGED_MFA_ROLES, ROLE_PERMISSIONS } from "@/lib/types";

export async function POST(req: Request) {
  const conn = getSupabaseAdmin();
  if (!conn.configured || !conn.client) {
    return NextResponse.json(
      { error: "Supabase database credentials are not configured on the server." },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
  }

  const { data: adminRow, error } = await conn.client
    .from("admin_users")
    .select("id, auth_user_id, email, full_name, role_code, password_hash, mfa_enabled, mfa_secret, is_active, last_login_at")
    .ilike("email", email)
    .single();

  if (error || !adminRow) {
    return NextResponse.json({ error: "Invalid administrator credentials." }, { status: 401 });
  }

  if (!adminRow.is_active) {
    return NextResponse.json({ error: "This administrator account has been suspended." }, { status: 403 });
  }

  let passwordValid = false;
  if (adminRow.password_hash) {
    passwordValid = verifyPassword(password, adminRow.password_hash);
  } else if (adminRow.auth_user_id) {
    // Fallback to Supabase Auth password verification when admin is linked to Supabase Auth
    const { data: authData, error: authErr } = await conn.client.auth.signInWithPassword({
      email,
      password
    });
    passwordValid = !authErr && Boolean(authData?.user?.id === adminRow.auth_user_id);
  }

  if (!passwordValid) {
    await conn.client.from("system_logs").insert({
      level: "WARN",
      service: "AUTH",
      message: `Failed admin sign-in attempt for ${email}`
    });
    return NextResponse.json({ error: "Invalid administrator credentials." }, { status: 401 });
  }

  const roleCode = adminRow.role_code as AdminRoleCode;
  const mfaRequired = PRIVILEGED_MFA_ROLES.has(roleCode) || Boolean(adminRow.mfa_enabled);
  const permissions = ROLE_PERMISSIONS[roleCode] ?? [];

  if (mfaRequired) {
    let secret = adminRow.mfa_secret as string | null;
    let needsEnrollment = !adminRow.mfa_enabled || !secret;
    if (!secret) {
      secret = generateTotpSecret();
      await conn.client
        .from("admin_users")
        .update({ mfa_secret: secret, updated_at: new Date().toISOString() })
        .eq("id", adminRow.id);
      needsEnrollment = true;
    }

    const pendingToken = signSessionToken(
      {
        sub: adminRow.id,
        email: adminRow.email,
        roleCode,
        mfaVerified: false
      },
      10 * 60
    );

    return NextResponse.json({
      token: pendingToken,
      mfaChallengeRequired: true,
      needsMfaEnrollment: needsEnrollment,
      ...(needsEnrollment
        ? {
            otpAuthUri: buildOtpAuthUri(adminRow.email, secret),
            manualSecret: secret
          }
        : {}),
      admin: {
        id: adminRow.id,
        email: adminRow.email,
        fullName: adminRow.full_name,
        roleCode,
        permissions,
        mfaEnabled: Boolean(adminRow.mfa_enabled),
        mfaRequired,
        mfaVerified: false,
        lastLoginAt: adminRow.last_login_at ?? null
      }
    });
  }

  const nowIso = new Date().toISOString();
  await conn.client
    .from("admin_users")
    .update({ last_login_at: nowIso, updated_at: nowIso })
    .eq("id", adminRow.id);

  await writeAdminAuditLog({
    supabase: conn.client,
    admin: { id: adminRow.id, email: adminRow.email, roleCode },
    action: "ADMIN_SIGN_IN",
    resourceType: "SESSION",
    resourceId: adminRow.id,
    req
  });

  const token = signSessionToken({
    sub: adminRow.id,
    email: adminRow.email,
    roleCode,
    mfaVerified: false
  });

  return NextResponse.json({
    token,
    mfaChallengeRequired: false,
    needsMfaEnrollment: false,
    admin: {
      id: adminRow.id,
      email: adminRow.email,
      fullName: adminRow.full_name,
      roleCode,
      permissions,
      mfaEnabled: false,
      mfaRequired: false,
      mfaVerified: false,
      lastLoginAt: nowIso
    }
  });
}
