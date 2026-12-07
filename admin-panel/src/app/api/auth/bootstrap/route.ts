import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  buildOtpAuthUri,
  generateTotpSecret,
  hashPassword,
  signSessionToken,
  writeAdminAuditLog
} from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { ROLE_PERMISSIONS } from "@/lib/types";

export async function POST(req: Request) {
  const conn = getSupabaseAdmin();
  if (!conn.configured || !conn.client) {
    return NextResponse.json(
      { error: "Supabase server configuration is required before bootstrapping." },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const fullName = String(body.fullName ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const passcode = String(body.passcode ?? "").trim();

  if (fullName.length < 2) {
    return NextResponse.json({ error: "Full name is required." }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  if (password.length < 10) {
    return NextResponse.json(
      { error: "Super Admin password must be at least 10 characters." },
      { status: 400 }
    );
  }

  const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE ?? "").trim();
  if (envPasscode) {
    const a = Buffer.from(passcode, "utf8");
    const b = Buffer.from(envPasscode, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return NextResponse.json({ error: "Invalid bootstrap passcode." }, { status: 403 });
    }
  }

  const { count, error: countErr } = await conn.client
    .from("admin_users")
    .select("id", { count: "exact", head: true })
    .eq("role_code", "SUPER_ADMIN");

  if (countErr) {
    return NextResponse.json({ error: countErr.message }, { status: 500 });
  }
  if ((count ?? 0) > 0) {
    return NextResponse.json(
      { error: "Super Admin account has already been claimed. Sign in instead." },
      { status: 409 }
    );
  }

  const mfaSecret = generateTotpSecret();
  const passwordHash = hashPassword(password);

  const { data: created, error: insertErr } = await conn.client
    .from("admin_users")
    .insert({
      email,
      full_name: fullName,
      role_code: "SUPER_ADMIN",
      password_hash: passwordHash,
      mfa_enabled: false,
      mfa_secret: mfaSecret,
      is_active: true
    })
    .select("id, email, full_name, role_code")
    .single();

  if (insertErr || !created) {
    return NextResponse.json(
      { error: insertErr?.message ?? "Failed to create Super Admin account" },
      { status: 500 }
    );
  }

  await writeAdminAuditLog({
    supabase: conn.client,
    admin: { id: created.id, email: created.email, roleCode: "SUPER_ADMIN" },
    action: "SUPER_ADMIN_BOOTSTRAPPED",
    resourceType: "ADMIN_USER",
    resourceId: created.id,
    justification: "Initial first-run Super Admin setup",
    req
  });

  const pendingToken = signSessionToken(
    {
      sub: created.id,
      email: created.email,
      roleCode: "SUPER_ADMIN",
      mfaVerified: false
    },
    15 * 60
  );

  return NextResponse.json({
    token: pendingToken,
    mfaChallengeRequired: true,
    needsMfaEnrollment: true,
    otpAuthUri: buildOtpAuthUri(created.email, mfaSecret),
    manualSecret: mfaSecret,
    admin: {
      id: created.id,
      email: created.email,
      fullName: created.full_name,
      roleCode: "SUPER_ADMIN",
      permissions: ROLE_PERMISSIONS.SUPER_ADMIN,
      mfaEnabled: false,
      mfaRequired: true,
      mfaVerified: false,
      lastLoginAt: null
    }
  });
}
