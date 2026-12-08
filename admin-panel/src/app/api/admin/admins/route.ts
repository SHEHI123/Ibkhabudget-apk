import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { toEpochMs, toIso, toIsoOrNull } from "@/lib/firebase-admin";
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

  const snap = await guard.db.collection("admin_users").get();

  const items = snap.docs
    .map((doc) => {
      const r = doc.data() as Record<string, unknown>;
      return {
        id: doc.id,
        email: String(r.email ?? ""),
        full_name: String(r.fullName ?? r.full_name ?? "Admin"),
        role_code: String(r.roleCode ?? r.role_code) as AdminRoleCode,
        mfa_enabled: Boolean(r.mfaEnabled ?? r.mfa_enabled ?? false),
        mfa_verified_at: toIsoOrNull(r.mfaVerifiedAt ?? r.mfa_verified_at),
        is_active: r.isActive !== false && r.is_active !== false,
        last_login_at: toIsoOrNull(r.lastLoginAt ?? r.last_login_at),
        created_at: toIso(r.createdAt ?? r.created_at),
        _sortMs: toEpochMs(r.createdAt ?? r.created_at, 0)
      };
    })
    .sort((a, b) => a._sortMs - b._sortMs)
    .map(({ _sortMs: _ignored, ...rest }) => rest);

  return NextResponse.json({
    items,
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
    return NextResponse.json(
      { error: "Initial admin password must be at least 10 characters." },
      { status: 400 }
    );
  }

  const existing = await guard.db
    .collection("admin_users")
    .where("email", "==", email)
    .limit(1)
    .get();
  if (!existing.empty) {
    return NextResponse.json(
      { error: `An administrator with email ${email} already exists.` },
      { status: 409 }
    );
  }

  const requiresMfa = PRIVILEGED_MFA_ROLES.has(roleCode);
  const mfaSecret = requiresMfa ? generateTotpSecret() : null;
  const docRef = guard.db.collection("admin_users").doc();

  await docRef.set({
    email,
    fullName,
    roleCode,
    passwordHash: hashPassword(password),
    mfaEnabled: false,
    mfaSecret,
    isActive: true,
    createdBy: guard.admin.id,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: "ADMIN_ACCOUNT_CREATED",
    resourceType: "ADMIN_USER",
    resourceId: docRef.id,
    req,
    metadata: { email, roleCode, requiresMfa }
  });

  return NextResponse.json({
    item: {
      id: docRef.id,
      email,
      full_name: fullName,
      role_code: roleCode,
      mfa_enabled: false,
      is_active: true,
      created_at: new Date().toISOString()
    },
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

  const adminRef = guard.db.collection("admin_users").doc(adminId);
  const adminSnap = await adminRef.get();
  if (!adminSnap.exists) {
    return NextResponse.json({ error: "Administrator not found." }, { status: 404 });
  }

  if (action === "CHANGE_ROLE") {
    const roleCode = String(body.roleCode ?? "").trim().toUpperCase() as AdminRoleCode;
    if (!(roleCode in ROLE_META)) {
      return NextResponse.json({ error: "Invalid administrator role." }, { status: 400 });
    }
    await adminRef.update({ roleCode, updatedAt: FieldValue.serverTimestamp() });

    await writeAdminAuditLog({
      db: guard.db,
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
    await adminRef.update({ isActive, updatedAt: FieldValue.serverTimestamp() });

    await writeAdminAuditLog({
      db: guard.db,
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
    const targetEmail = String(adminSnap.get("email") ?? "");
    await adminRef.update({
      mfaEnabled: false,
      mfaSecret: newSecret,
      mfaVerifiedAt: null,
      updatedAt: FieldValue.serverTimestamp()
    });

    await writeAdminAuditLog({
      db: guard.db,
      admin: guard.admin,
      action: "ADMIN_MFA_RESET",
      resourceType: "ADMIN_USER",
      resourceId: adminId,
      req
    });
    return NextResponse.json({
      ok: true,
      otpAuthUri: buildOtpAuthUri(targetEmail, newSecret),
      manualSecret: newSecret
    });
  }

  return NextResponse.json({ error: `Unsupported action: ${action}` }, { status: 400 });
}
