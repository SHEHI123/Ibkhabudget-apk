import { FieldValue } from "firebase-admin/firestore";
import { corsJson, corsPreflight } from "@/lib/cors";
import { ensureCoreSeedData, getFirebaseAdmin } from "@/lib/firebase-admin";
import {
  appendPaymentCallbackParams,
  createPayVesselDynamicAccount,
  getPayVesselConfig,
  initializePayVesselHostedCheckout,
  isValidPaymentReturnUrl,
  signPayVesselCheckoutToken
} from "@/lib/payvessel";

function resolvePublicServerOrigin(req: Request, settingsWebhookBaseUrl: string): string {
  const configured = settingsWebhookBaseUrl.trim().replace(/\/+$/, "");
  if (configured.startsWith("https://") || configured.startsWith("http://")) {
    return configured;
  }
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}`;
  }
  try {
    const parsed = new URL(req.url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return "";
  }
}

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

  const rawReturnUrl = body.returnUrl;
  const validatedReturnUrl = isValidPaymentReturnUrl(rawReturnUrl)
    ? rawReturnUrl.trim()
    : "";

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
  const amountNaira = Number((amountMinor / 100).toFixed(2));

  if (!email) {
    return corsJson(
      { error: "Account email is required for PayVessel checkout." },
      { status: 400 }
    );
  }

  const adminOrigin = resolvePublicServerOrigin(
    req,
    String(settings.webhookBaseUrl ?? settings.webhook_base_url ?? "")
  );

  const checkoutReturnCallback = validatedReturnUrl
    ? appendPaymentCallbackParams(validatedReturnUrl, {
        reference,
        status: "paid",
        planCode
      })
    : `${adminOrigin}/pay/${encodeURIComponent(reference)}`;

  const [hostedResult, vaResult] = await Promise.all([
    initializePayVesselHostedCheckout({
      config: pvConfig,
      email,
      name: fullName,
      phoneNumber,
      amountNaira,
      currency,
      reference,
      redirectUrl: checkoutReturnCallback,
      metadata: {
        userId: uid,
        planCode,
        billingCycle,
        businessId
      }
    }),
    createPayVesselDynamicAccount({
      config: pvConfig,
      email,
      name: fullName,
      phoneNumber
    })
  ]);

  if (!hostedResult.ok && (!vaResult.ok || vaResult.banks.length === 0)) {
    return corsJson(
      {
        error:
          vaResult.message ||
          hostedResult.message ||
          "Failed to initialize PayVessel checkout."
      },
      { status: 502 }
    );
  }

  const primaryBank = vaResult.banks[0] ?? null;
  const trackingReference =
    primaryBank?.trackingReference || hostedResult.providerReference || reference;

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
      planName: String(planData.name ?? planCode),
      billingCycle,
      amountMinor: Math.round(amountMinor),
      currency,
      provider: "PAYVESSEL",
      reference,
      trackingReference,
      providerReference: hostedResult.providerReference || trackingReference,
      customerEmail: email,
      customerName: fullName,
      virtualAccountNumber: primaryBank?.accountNumber ?? "",
      virtualBankName: primaryBank?.bankName ?? "",
      virtualAccountName: primaryBank?.accountName ?? "",
      accountExpiresAt: primaryBank?.expireDate ?? "",
      banks: vaResult.banks,
      returnUrl: validatedReturnUrl || "",
      hostedCheckoutUrl: hostedResult.checkoutUrl || "",
      verificationStatus: "PENDING_WEBHOOK",
      updatedAt: FieldValue.serverTimestamp(),
      ...(paymentQuery.empty ? { createdAt: FieldValue.serverTimestamp() } : {})
    },
    { merge: true }
  );

  if (adminOrigin && !String(settings.webhookBaseUrl ?? "").trim()) {
    await conn.db
      .collection("public_site_config")
      .doc("homepage")
      .set(
        { publicPaymentBaseUrl: adminOrigin, updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      )
      .catch(() => {});
  }

  const checkoutToken = await signPayVesselCheckoutToken(conn.db, reference, uid);
  const bridgeCheckoutUrl = `${adminOrigin}/pay/${encodeURIComponent(reference)}?token=${encodeURIComponent(checkoutToken)}`;
  const checkoutUrl = hostedResult.checkoutUrl || bridgeCheckoutUrl;

  return corsJson({
    ok: true,
    provider: "PAYVESSEL",
    mode: pvConfig.mode,
    reference,
    trackingReference,
    amountMinor: Math.round(amountMinor),
    amountNaira,
    currency,
    checkoutUrl,
    bridgeCheckoutUrl,
    hostedCheckoutUrl: hostedResult.checkoutUrl || null,
    returnUrl: validatedReturnUrl || null,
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
