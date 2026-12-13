import { FieldValue } from "firebase-admin/firestore";
import { corsJson, corsPreflight } from "@/lib/cors";
import { ensureCoreSeedData, getFirebaseAdmin } from "@/lib/firebase-admin";
import { createPayVesselDynamicAccount, getPayVesselConfig } from "@/lib/payvessel";

export async function OPTIONS() {
  return corsPreflight();
}

export async function POST(req: Request) {
  const conn = getFirebaseAdmin();
  if (!conn.configured || !conn.db || !conn.auth) {
    return corsJson(
      { error: conn.configError ?? "Firebase Admin is not configured on the server." },
      { status: 503 }
    );
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!idToken) {
    return corsJson({ error: "Firebase ID token is required." }, { status: 401 });
  }

  let uid = "";
  let userEmail = "";
  let decodedName = "";
  try {
    const decoded = await conn.auth.verifyIdToken(idToken);
    uid = decoded.uid;
    userEmail = (decoded.email ?? "").trim();
    decodedName = String(decoded.name ?? "").trim();
  } catch {
    return corsJson(
      { error: "Invalid or expired Firebase authentication token." },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return corsJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const planCode = String(body.planCode ?? "").trim().toUpperCase();
  const billingCycle = String(body.billingCycle ?? "MONTHLY").trim().toUpperCase();
  const businessId = String(body.businessId ?? "").trim();
  const rawReference = String(body.reference ?? "").trim();
  const reference =
    rawReference ||
    `PV-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  if (!["STARTER", "PROFESSIONAL", "BUSINESS_PLUS"].includes(planCode)) {
    return corsJson(
      { error: `Unsupported paid plan code: ${planCode}` },
      { status: 400 }
    );
  }
  if (!["MONTHLY", "ANNUAL"].includes(billingCycle)) {
    return corsJson(
      { error: "billingCycle must be MONTHLY or ANNUAL." },
      { status: 400 }
    );
  }

  await ensureCoreSeedData(conn.db);

  const [pvConfig, settingsSnap, planSnap, userSnap] = await Promise.all([
    getPayVesselConfig(conn.db),
    conn.db.collection("platform_settings").doc("global").get(),
    conn.db.collection("subscription_plans").doc(planCode).get(),
    conn.db.collection("users").doc(uid).get()
  ]);

  if (!pvConfig.enabled) {
    return corsJson(
      { error: "PayVessel gateway is currently paused in Admin Settings." },
      { status: 403 }
    );
  }

  if (!pvConfig.apiKey || !pvConfig.apiSecret || !pvConfig.businessId) {
    return corsJson(
      {
        error:
          "PayVessel API credentials are not configured yet. Enter API Key, Secret Key, and Business ID in Admin → Platform Config."
      },
      { status: 503 }
    );
  }

  const planData = (planSnap.data() ?? {}) as Record<string, unknown>;
  const amountMinor =
    billingCycle === "ANNUAL"
      ? Number(planData.annualPriceMinor ?? planData.annual_price_minor ?? 0)
      : Number(planData.monthlyPriceMinor ?? planData.monthly_price_minor ?? 0);

  if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
    return corsJson(
      { error: `Plan ${planCode} price is not configured.` },
      { status: 400 }
    );
  }

  const settings = (settingsSnap.data() ?? {}) as Record<string, unknown>;
  const userData = (userSnap.data() ?? {}) as Record<string, unknown>;
  const email = userEmail || String(userData.email ?? "").trim();
  const fullName = String(
    userData.fullName ?? decodedName ?? "IBKHABUDGET Merchant"
  ).trim();
  const phoneNumber = String(
    body.phoneNumber ?? userData.phone ?? "08000000000"
  ).trim();
  const currency = String(settings.defaultCurrency ?? "NGN").trim().toUpperCase();

  if (!email) {
    return corsJson(
      { error: "Account email is required for PayVessel checkout." },
      { status: 400 }
    );
  }

  const vaResult = await createPayVesselDynamicAccount({
    config: pvConfig,
    email,
    name: fullName,
    phoneNumber
  });

  if (!vaResult.ok || vaResult.banks.length === 0) {
    return corsJson(
      {
        error: vaResult.message || "Failed to generate PayVessel bank account."
      },
      { status: 502 }
    );
  }

  const primaryBank = vaResult.banks[0];
  const trackingReference = primaryBank.trackingReference || reference;

  const paymentQuery = await conn.db
    .collection("subscription_payments")
    .where("reference", "==", reference)
    .limit(1)
    .get();
  const paymentRef = paymentQuery.empty
    ? conn.db
        .collection("subscription_payments")
        .doc(`pay_${reference.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 100)}`)
    : paymentQuery.docs[0].ref;

  await paymentRef.set(
    {
      userId: uid,
      subscriptionId: uid,
      planCode,
      billingCycle,
      amountMinor: Math.round(amountMinor),
      provider: "PAYVESSEL",
      reference,
      trackingReference,
      virtualAccountNumber: primaryBank.accountNumber,
      virtualBankName: primaryBank.bankName,
      virtualAccountName: primaryBank.accountName,
      accountExpiresAt: primaryBank.expireDate,
      verificationStatus: "PENDING_WEBHOOK",
      updatedAt: FieldValue.serverTimestamp(),
      ...(paymentQuery.empty ? { createdAt: FieldValue.serverTimestamp() } : {})
    },
    { merge: true }
  );

  return corsJson({
    ok: true,
    provider: "PAYVESSEL",
    mode: pvConfig.mode,
    reference,
    trackingReference,
    amountMinor: Math.round(amountMinor),
    amountNaira: Number((amountMinor / 100).toFixed(2)),
    currency,
    publicKey: pvConfig.publicKey,
    businessId: pvConfig.businessId,
    customer: {
      email,
      name: fullName,
      phoneNumber
    },
    primaryBank,
    banks: vaResult.banks
  });
}
