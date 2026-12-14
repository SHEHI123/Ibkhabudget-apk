import crypto from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { ensureCoreSeedData, getFirebaseAdmin } from "@/lib/firebase-admin";
import {
  buildOtpAuthUri,
  generateTotpSecret,
  hashPassword,
  signSessionTokenAsync,
  writeAdminAuditLog
} from "@/lib/security";
import { ROLE_PERMISSIONS } from "@/lib/types";

export async function POST(req: Request) {
  const conn = getFirebaseAdmin();
  if (!conn.configured || !conn.db) {
    return NextResponse.json(
      { error: "Firebase Admin server configuration is required before bootstrapping." },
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

  await ensureCoreSeedData(conn.db);

  const existingSuperAdmins = await conn.db
    .collection("admin_users")
    .where("roleCode", "==", "SUPER_ADMIN")
    .limit(1)
    .get();

  if (!existingSuperAdmins.empty) {
    return NextResponse.json(
      { error: "Super Admin account has already been claimed. Sign in instead." },
      { status: 409 }
    );
  }

  const mfaSecret = generateTotpSecret();
  const passwordHash = hashPassword(password);
  const adminRef = conn.db.collection("admin_users").doc();

  await adminRef.set({
    email,
    fullName,
    roleCode: "SUPER_ADMIN",
    passwordHash,
    mfaEnabled: false,
    mfaSecret,
    isActive: true,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });

  await writeAdminAuditLog({
    db: conn.db,
    admin: { id: adminRef.id, email, roleCode: "SUPER_ADMIN" },
    action: "SUPER_ADMIN_BOOTSTRAPPED",
    resourceType: "ADMIN_USER",
    resourceId: adminRef.id,
    justification: "Initial first-run Super Admin setup",
    req
  });

  const pendingToken = await signSessionTokenAsync(
    conn.db,
    {
      sub: adminRef.id,
      email,
      roleCode: "SUPER_ADMIN",
      mfaVerified: false
    },
    15 * 60
  );

  return NextResponse.json({
    token: pendingToken,
    mfaChallengeRequired: true,
    needsMfaEnrollment: true,
    otpAuthUri: buildOtpAuthUri(email, mfaSecret),
    manualSecret: mfaSecret,
    admin: {
      id: adminRef.id,
      email,
      fullName,
      roleCode: "SUPER_ADMIN",
      permissions: ROLE_PERMISSIONS.SUPER_ADMIN,
      mfaEnabled: false,
      mfaRequired: true,
      mfaVerified: false,
      lastLoginAt: null
    }
  });
}
