import { randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { corsJson, corsPreflight } from "@/lib/cors";
import { getFirebaseAdmin } from "@/lib/firebase-admin";

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ASSIGNABLE_ROLES = new Set([
  "ADMIN",
  "MANAGER",
  "CASHIER",
  "INVENTORY_MANAGER",
  "ACCOUNTANT"
]);

function fallbackMaxStaff(planCode: string): number {
  switch (planCode) {
    case "FREE":
      return 2;
    case "STARTER":
      return 5;
    case "PROFESSIONAL":
      return 20;
    case "BUSINESS_PLUS":
      return -1;
    default:
      return 2;
  }
}

export async function OPTIONS() {
  return corsPreflight();
}

export async function POST(req: Request) {
  const conn = getFirebaseAdmin();
  if (!conn.configured || !conn.db || !conn.auth) {
    return corsJson(
      {
        code: "ADMIN_NOT_CONFIGURED",
        error:
          conn.configError ??
          "Server staff provisioning is not configured on this host."
      },
      { status: 503 }
    );
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!idToken) {
    return corsJson({ error: "Please sign in first." }, { status: 401 });
  }

  let callerUid = "";
  try {
    const decoded = await conn.auth.verifyIdToken(idToken);
    callerUid = decoded.uid;
  } catch {
    return corsJson(
      { error: "Invalid or expired session. Please sign in again." },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return corsJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const businessId = String(body.businessId ?? "").trim();
  const staffName = String(body.staffName ?? "").trim().slice(0, 120);
  const staffEmail = String(body.staffEmail ?? "").trim().toLowerCase().slice(0, 200);
  const password = typeof body.password === "string" ? body.password : "";
  const staffPhone = String(body.staffPhone ?? "").trim().slice(0, 40);
  const roleCode = String(body.roleCode ?? "CASHIER").trim().toUpperCase();
  const branchId = String(body.branchId ?? "").trim().slice(0, 128);
  const operatorPinHash = String(body.operatorPinHash ?? "").trim().slice(0, 128);

  if (!VALID_ID_RE.test(businessId)) {
    return corsJson({ error: "Invalid business ID." }, { status: 400 });
  }
  if (!staffName) {
    return corsJson({ error: "Staff name is required." }, { status: 400 });
  }
  if (!EMAIL_RE.test(staffEmail)) {
    return corsJson({ error: "Enter a valid staff email address." }, { status: 400 });
  }
  if (password.length < 6 || password.length > 128) {
    return corsJson(
      { error: "Staff password must be between 6 and 128 characters." },
      { status: 400 }
    );
  }
  if (!ASSIGNABLE_ROLES.has(roleCode)) {
    return corsJson({ error: "Unsupported staff role." }, { status: 400 });
  }
  if (branchId && !VALID_ID_RE.test(branchId)) {
    return corsJson({ error: "Invalid branch ID." }, { status: 400 });
  }
  if (operatorPinHash && !/^[a-zA-Z0-9_]+$/.test(operatorPinHash)) {
    return corsJson({ error: "Invalid operator PIN format." }, { status: 400 });
  }

  const db = conn.db;
  const bizSnap = await db.collection("businesses").doc(businessId).get();
  if (!bizSnap.exists) {
    return corsJson({ error: "Business not found." }, { status: 404 });
  }

  const bizData = bizSnap.data() ?? {};
  const ownerUserId = String(bizData.ownerUserId ?? "").trim();
  if (!ownerUserId || !VALID_ID_RE.test(ownerUserId)) {
    return corsJson({ error: "Business owner record is invalid." }, { status: 400 });
  }

  // Authorize caller: must be business owner OR active OWNER/ADMIN staff member
  let authorized = callerUid === ownerUserId;
  if (!authorized) {
    const grantSnap = await db
      .collection("staff_access")
      .doc(`${businessId}_${callerUid}`)
      .get();
    if (grantSnap.exists) {
      const g = grantSnap.data() ?? {};
      const callerRole = String(g.roleCode ?? "").toUpperCase();
      if (g.active === true && (callerRole === "OWNER" || callerRole === "ADMIN")) {
        authorized = true;
      }
    }
  }
  if (!authorized) {
    return corsJson(
      { error: "Only the business owner or an Admin can add staff accounts." },
      { status: 403 }
    );
  }

  // Validate branch belongs to this business if provided
  if (branchId) {
    const branchSnap = await db.collection("branches").doc(branchId).get();
    if (!branchSnap.exists || String(branchSnap.data()?.businessId ?? "") !== businessId) {
      return corsJson({ error: "Selected branch does not belong to this business." }, { status: 400 });
    }
  }

  // Check active staff limit against owner's subscription plan
  const [subSnap, membersSnap] = await Promise.all([
    db.collection("subscriptions").where("userId", "==", ownerUserId).limit(1).get(),
    db
      .collection("business_members")
      .where("ownerUserId", "==", ownerUserId)
      .where("businessId", "==", businessId)
      .get()
  ]);

  const activeStaffCount = membersSnap.docs.filter((d) => Boolean(d.data().active)).length;
  const subData = subSnap.empty ? null : subSnap.docs[0].data();
  const rawPlanCode = String(subData?.planCode ?? "FREE").toUpperCase();
  const subStatus = String(subData?.status ?? "ACTIVE").toUpperCase();
  const renewsAt = Number(subData?.renewsAt ?? 0);
  const graceEndsAt = Number(subData?.graceEndsAt ?? 0);
  const now = Date.now();
  const expired =
    rawPlanCode !== "FREE" &&
    (subStatus === "EXPIRED" ||
      subStatus === "CANCELLED" ||
      (graceEndsAt > 0 && now > graceEndsAt) ||
      (renewsAt > 0 && subStatus === "ACTIVE" && now > renewsAt + 3 * 86_400_000));
  const effectivePlanCode = expired ? "FREE" : rawPlanCode;

  const planSnap = await db.collection("subscription_plans").doc(effectivePlanCode).get();
  const rawMaxStaff = planSnap.exists ? planSnap.data()?.maxStaff : undefined;
  const maxStaff =
    typeof rawMaxStaff === "number" ? rawMaxStaff : fallbackMaxStaff(effectivePlanCode);

  if (maxStaff > 0 && activeStaffCount >= maxStaff) {
    return corsJson(
      {
        error: `Staff limit (${maxStaff} active members) reached on ${effectivePlanCode} plan. Upgrade to add more staff.`
      },
      { status: 403 }
    );
  }

  // Create Firebase Auth user — never overwrite an existing unrelated user's password
  let staffUid = "";
  try {
    const createdUser = await conn.auth.createUser({
      email: staffEmail,
      password,
      displayName: staffName,
      emailVerified: true,
      disabled: false
    });
    staffUid = createdUser.uid;
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code ?? "")
        : "";
    if (code === "auth/email-already-exists") {
      return corsJson(
        {
          code: "EMAIL_EXISTS",
          error:
            "An account with this email already exists. Leave the password field blank to invite them using their existing password or Google account."
        },
        { status: 409 }
      );
    }
    if (code === "auth/invalid-password") {
      return corsJson(
        { error: "Password must be at least 6 characters long." },
        { status: 400 }
      );
    }
    return corsJson(
      { error: "Could not create staff login account. Please try again." },
      { status: 500 }
    );
  }

  const memberId = randomUUID();
  const grantId = `${businessId}_${staffUid}`;
  const batch = db.batch();

  const userRef = db.collection("users").doc(staffUid);
  batch.set(
    userRef,
    {
      userId: staffUid,
      fullName: staffName,
      email: staffEmail,
      phone: staffPhone,
      emailVerified: true,
      suspended: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    },
    { merge: true }
  );

  const memberData: Record<string, unknown> = {
    ownerUserId,
    businessId,
    userId: staffUid,
    staffName,
    staffEmail,
    staffPhone,
    roleCode,
    active: true,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  };
  if (branchId) memberData.branchId = branchId;
  if (operatorPinHash) memberData.operatorPinHash = operatorPinHash;
  batch.set(db.collection("business_members").doc(memberId), memberData);

  const grantData: Record<string, unknown> = {
    businessId,
    ownerUserId,
    staffUid,
    memberId,
    roleCode,
    active: true,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  };
  if (branchId) grantData.branchId = branchId;
  batch.set(db.collection("staff_access").doc(grantId), grantData);

  const staffSubRef = db.collection("subscriptions").doc(staffUid);
  batch.set(
    staffSubRef,
    {
      userId: staffUid,
      planCode: "FREE",
      billingCycle: "MONTHLY",
      status: "ACTIVE",
      startedAt: now,
      renewsAt: now + 365 * 86_400_000,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    },
    { merge: true }
  );

  try {
    await batch.commit();
  } catch {
    // Roll back Auth user creation if Firestore batch fails
    await conn.auth.deleteUser(staffUid).catch(() => {});
    return corsJson(
      { error: "Failed to save staff permissions. Please try again." },
      { status: 500 }
    );
  }

  return corsJson({
    ok: true,
    memberId,
    staffUid,
    staffName,
    staffEmail,
    roleCode,
    accountCreated: true
  });
}
