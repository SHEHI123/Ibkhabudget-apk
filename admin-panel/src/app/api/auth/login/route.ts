import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { getFirebaseAdmin, toIsoOrNull } from "@/lib/firebase-admin";
import {
  buildOtpAuthUri,
  generateTotpSecret,
  signSessionTokenAsync,
  verifyPassword,
  writeAdminAuditLog
} from "@/lib/security";
import { AdminRoleCode, PRIVILEGED_MFA_ROLES, ROLE_PERMISSIONS } from "@/lib/types";

export async function POST(req: Request) {
  const conn = getFirebaseAdmin();
  if (!conn.configured || !conn.db) {
    return NextResponse.json(
      { error: conn.configError ?? "Firebase Admin credentials are not configured on the server." },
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

  const snap = await conn.db
    .collection("admin_users")
    .where("email", "==", email)
    .limit(1)
    .get();

  if (snap.empty) {
    return NextResponse.json({ error: "Invalid administrator credentials." }, { status: 401 });
  }

  const adminDoc = snap.docs[0];
  const adminRow = adminDoc.data() as Record<string, unknown>;

  if (adminRow.isActive === false || adminRow.is_active === false) {
    return NextResponse.json(
      { error: "This administrator account has been suspended." },
      { status: 403 }
    );
  }

  const passwordHash = String(adminRow.passwordHash ?? adminRow.password_hash ?? "");
  const passwordValid = passwordHash ? verifyPassword(password, passwordHash) : false;

  if (!passwordValid) {
    await conn.db.collection("system_logs").add({
      level: "WARN",
      service: "AUTH",
      message: `Failed admin sign-in attempt for ${email}`,
      createdAt: FieldValue.serverTimestamp()
    });
    return NextResponse.json({ error: "Invalid administrator credentials." }, { status: 401 });
  }

  const roleCode = String(adminRow.roleCode ?? adminRow.role_code) as AdminRoleCode;
  const fullName = String(adminRow.fullName ?? adminRow.full_name ?? "Admin");
  const mfaEnabled = Boolean(adminRow.mfaEnabled ?? adminRow.mfa_enabled);
  const mfaRequired = PRIVILEGED_MFA_ROLES.has(roleCode) || mfaEnabled;
  const permissions = ROLE_PERMISSIONS[roleCode] ?? [];

  if (mfaRequired) {
    let secret = (adminRow.mfaSecret ?? adminRow.mfa_secret) as string | null;
    let needsEnrollment = !mfaEnabled || !secret;
    if (!secret) {
      secret = generateTotpSecret();
      await adminDoc.ref.update({
        mfaSecret: secret,
        updatedAt: FieldValue.serverTimestamp()
      });
      needsEnrollment = true;
    }

    const pendingToken = await signSessionTokenAsync(
      conn.db,
      {
        sub: adminDoc.id,
        email,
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
            otpAuthUri: buildOtpAuthUri(email, secret),
            manualSecret: secret
          }
        : {}),
      admin: {
        id: adminDoc.id,
        email,
        fullName,
        roleCode,
        permissions,
        mfaEnabled,
        mfaRequired,
        mfaVerified: false,
        lastLoginAt: toIsoOrNull(adminRow.lastLoginAt ?? adminRow.last_login_at)
      }
    });
  }

  const nowIso = new Date().toISOString();
  await adminDoc.ref.update({
    lastLoginAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });

  await writeAdminAuditLog({
    db: conn.db,
    admin: { id: adminDoc.id, email, roleCode },
    action: "ADMIN_SIGN_IN",
    resourceType: "SESSION",
    resourceId: adminDoc.id,
    req
  });

  const token = await signSessionTokenAsync(conn.db, {
    sub: adminDoc.id,
    email,
    roleCode,
    mfaVerified: false
  });

  return NextResponse.json({
    token,
    mfaChallengeRequired: false,
    needsMfaEnrollment: false,
    admin: {
      id: adminDoc.id,
      email,
      fullName,
      roleCode,
      permissions,
      mfaEnabled: false,
      mfaRequired: false,
      mfaVerified: false,
      lastLoginAt: nowIso
    }
  });
}
