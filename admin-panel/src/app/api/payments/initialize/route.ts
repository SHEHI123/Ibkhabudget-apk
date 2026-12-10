import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { ensureCoreSeedData, getFirebaseAdmin } from "@/lib/firebase-admin";

export async function POST(req: Request) {
  const conn = getFirebaseAdmin();
  if (!conn.configured || !conn.db || !conn.auth) {
    return NextResponse.json(
      { error: conn.configError ?? "Firebase Admin is not configured on the server." },
      { status: 503 }
    );
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!idToken) {
    return NextResponse.json({ error: "Firebase ID token is required." }, { status: 401 });
  }

  let uid = "";
  let userEmail = "";
  try {
    const decoded = await conn.auth.verifyIdToken(idToken);
    uid = decoded.uid;
    userEmail = (decoded.email ?? "").trim();
  } catch {
    return NextResponse.json({ error: "Invalid or expired Firebase authentication token." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const planCode = String(body.planCode ?? "").trim().toUpperCase();
  const billingCycle = String(body.billingCycle ?? "MONTHLY").trim().toUpperCase();
  const provider = String(body.provider ?? "PAYSTACK").trim().toUpperCase();
  const businessId = String(body.businessId ?? "").trim();
  const rawReference = String(body.reference ?? "").trim();
  const reference =
    rawReference || `SUB-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  if (!["STARTER", "PROFESSIONAL", "BUSINESS_PLUS"].includes(planCode)) {
    return NextResponse.json({ error: `Unsupported paid plan code: ${planCode}` }, { status: 400 });
  }
  if (!["MONTHLY", "ANNUAL"].includes(billingCycle)) {
    return NextResponse.json({ error: "billingCycle must be MONTHLY or ANNUAL." }, { status: 400 });
  }
  if (provider !== "PAYSTACK" && provider !== "FLUTTERWAVE") {
    return NextResponse.json({ error: "provider must be PAYSTACK or FLUTTERWAVE." }, { status: 400 });
  }

  await ensureCoreSeedData(conn.db);

  const [settingsSnap, planSnap, userSnap] = await Promise.all([
    conn.db.collection("platform_settings").doc("global").get(),
    conn.db.collection("subscription_plans").doc(planCode).get(),
    conn.db.collection("users").doc(uid).get()
  ]);

  const settings = (settingsSnap.data() ?? {}) as Record<string, unknown>;
  if (provider === "PAYSTACK" && !Boolean(settings.paystackEnabled ?? true)) {
    return NextResponse.json({ error: "Paystack gateway is currently disabled in Admin Settings." }, { status: 403 });
  }
  if (provider === "FLUTTERWAVE" && !Boolean(settings.flutterwaveEnabled ?? true)) {
    return NextResponse.json({ error: "Flutterwave gateway is currently disabled in Admin Settings." }, { status: 403 });
  }

  const planData = (planSnap.data() ?? {}) as Record<string, unknown>;
  const amountMinor =
    billingCycle === "ANNUAL"
      ? Number(planData.annualPriceMinor ?? planData.annual_price_minor ?? 0)
      : Number(planData.monthlyPriceMinor ?? planData.monthly_price_minor ?? 0);

  if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
    return NextResponse.json({ error: `Plan ${planCode} price is not configured.` }, { status: 400 });
  }

  const userData = (userSnap.data() ?? {}) as Record<string, unknown>;
  const email = userEmail || String(userData.email ?? "").trim();
  const fullName = String(userData.fullName ?? "IBKHABUDGET Merchant").trim();
  const currency = String(settings.defaultCurrency ?? "NGN").trim().toUpperCase();

  if (!email) {
    return NextResponse.json({ error: "Account email is required for gateway checkout." }, { status: 400 });
  }

  const configuredBase = String(settings.webhookBaseUrl ?? "").trim().replace(/\/+$/, "");
  const requestOrigin = new URL(req.url).origin;
  const callbackOrigin = configuredBase.startsWith("http") ? configuredBase : requestOrigin;

  let checkoutUrl = "";

  if (provider === "PAYSTACK") {
    const secret = (process.env.PAYSTACK_SECRET_KEY ?? "").trim();
    if (!secret) {
      return NextResponse.json(
        { error: "PAYSTACK_SECRET_KEY is not configured in server secrets." },
        { status: 503 }
      );
    }

    const res = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email,
        amount: Math.round(amountMinor),
        currency,
        reference,
        callback_url: `${callbackOrigin}/?payment=success&ref=${encodeURIComponent(reference)}`,
        metadata: {
          userId: uid,
          planCode,
          billingCycle,
          businessId,
          reference
        }
      })
    });
    const json = (await res.json()) as {
      status?: boolean;
      message?: string;
      data?: { authorization_url?: string };
    };
    if (!res.ok || !json.status || !json.data?.authorization_url) {
      return NextResponse.json(
        { error: json.message ?? "Paystack transaction initialization failed." },
        { status: 502 }
      );
    }
    checkoutUrl = json.data.authorization_url;
  } else {
    const secret = (process.env.FLUTTERWAVE_SECRET_KEY ?? "").trim();
    if (!secret) {
      return NextResponse.json(
        { error: "FLUTTERWAVE_SECRET_KEY is not configured in server secrets." },
        { status: 503 }
      );
    }

    const res = await fetch("https://api.flutterwave.com/v3/payments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        tx_ref: reference,
        amount: Number((amountMinor / 100).toFixed(2)),
        currency,
        redirect_url: `${callbackOrigin}/?payment=success&ref=${encodeURIComponent(reference)}`,
        customer: {
          email,
          name: fullName
        },
        customizations: {
          title: `IBKHABUDGET ${planCode} (${billingCycle})`,
          description: `Subscription upgrade to ${planCode}`
        },
        meta: {
          userId: uid,
          planCode,
          billingCycle,
          businessId,
          reference
        }
      })
    });
    const json = (await res.json()) as {
      status?: string;
      message?: string;
      data?: { link?: string };
    };
    if (!res.ok || json.status !== "success" || !json.data?.link) {
      return NextResponse.json(
        { error: json.message ?? "Flutterwave checkout initialization failed." },
        { status: 502 }
      );
    }
    checkoutUrl = json.data.link;
  }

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
      provider,
      reference,
      verificationStatus: "PENDING_WEBHOOK",
      updatedAt: FieldValue.serverTimestamp(),
      ...(paymentQuery.empty ? { createdAt: FieldValue.serverTimestamp() } : {})
    },
    { merge: true }
  );

  return NextResponse.json({
    ok: true,
    checkoutUrl,
    reference,
    provider,
    amountMinor: Math.round(amountMinor)
  });
}
