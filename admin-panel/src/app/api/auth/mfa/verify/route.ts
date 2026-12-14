import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import {
  requireAdminSession,
  signSessionTokenAsync,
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

  const adminRef = guard.db.collection("admin_users").doc(guard.admin.id);
  const snap = await adminRef.get();
  const row = snap.data() as Record<string, unknown> | undefined;
  const mfaSecret = String(row?.mfaSecret ?? row?.mfa_secret ?? "");

  if (!row || !mfaSecret) {
    return NextResponse.json({ error: "MFA enrollment secret not initialized." }, { status: 400 });
  }

  if (!verifyTotpCode(mfaSecret, code)) {
    await guard.db.collection("system_logs").add({
      level: "WARN",
      service: "AUTH",
      message: `Invalid MFA TOTP attempt by ${guard.admin.email}`,
      createdAt: FieldValue.serverTimestamp()
    });
    return NextResponse.json({ error: "Invalid or expired 6-digit MFA code." }, { status: 401 });
  }

  const wasEnabled = Boolean(row.mfaEnabled ?? row.mfa_enabled);
  const nowIso = new Date().toISOString();
  await adminRef.update({
    mfaEnabled: true,
    mfaVerifiedAt: FieldValue.serverTimestamp(),
    lastLoginAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: wasEnabled ? "ADMIN_MFA_VERIFIED" : "ADMIN_MFA_ENROLLED_AND_VERIFIED",
    resourceType: "SESSION",
    resourceId: guard.admin.id,
    req
  });

  const fullToken = await signSessionTokenAsync(guard.db, {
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
