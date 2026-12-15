import { corsJson, corsPreflight } from "@/lib/cors";
import { getFirebaseAdmin } from "@/lib/firebase-admin";
import { activateSubscriptionFromGateway } from "@/lib/payment-activation";
import { resolveRemotePaymentBackendOrigin } from "@/lib/payment-proxy";
import {
  appendPaymentCallbackParams,
  confirmPayVesselTransaction,
  getPayVesselConfig,
  isValidPaymentReturnUrl,
  verifyPayVesselCheckoutToken
} from "@/lib/payvessel";

export async function OPTIONS() {
  return corsPreflight();
}

async function authorizePaymentSessionRequest(params: {
  req: Request;
  reference: string;
  token: string;
}) {
  const conn = getFirebaseAdmin();
  if (!conn.configured || !conn.db) {
    return {
      ok: false as const,
      unconfigured: true as const,
      response: corsJson(
        { error: conn.configError ?? "Firebase Admin is not configured on the server." },
        { status: 503 }
      )
    };
  }

  const ref = params.reference.trim();
  if (!ref) {
    return {
      ok: false as const,
      response: corsJson({ error: "Payment reference is required." }, { status: 400 })
    };
  }

  let authorizedUid = "";
  const authHeader = params.req.headers.get("authorization") ?? "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (params.token) {
    const tokenPayload = await verifyPayVesselCheckoutToken(conn.db, params.token, ref);
    if (!tokenPayload) {
      return {
        ok: false as const,
        response: corsJson(
          { error: "Checkout session link has expired or is invalid. Start payment again from Billing." },
          { status: 401 }
        )
      };
    }
    authorizedUid = tokenPayload.uid;
  } else if (idToken && conn.auth) {
    try {
      const decoded = await conn.auth.verifyIdToken(idToken);
      authorizedUid = decoded.uid;
    } catch {
      return {
        ok: false as const,
        response: corsJson({ error: "Invalid Firebase token." }, { status: 401 })
      };
    }
  } else {
    return {
      ok: false as const,
      response: corsJson({ error: "Missing checkout session authorization." }, { status: 401 })
    };
  }

  const payQuery = await conn.db
    .collection("subscription_payments")
    .where("userId", "==", authorizedUid)
    .where("reference", "==", ref)
    .limit(1)
    .get();

  if (payQuery.empty) {
    return {
      ok: false as const,
      response: corsJson(
        { error: "PayVessel checkout session was not found for this account." },
        { status: 404 }
      )
    };
  }

  return {
    ok: true as const,
    db: conn.db,
    uid: authorizedUid,
    reference: ref,
    payDoc: payQuery.docs[0]
  };
}

function buildPublicSessionView(
  data: Record<string, unknown>,
  pvConfig: Awaited<ReturnType<typeof getPayVesselConfig>>
) {
  const reference = String(data.reference ?? "").trim();
  const planCode = String(data.planCode ?? "STARTER").trim();
  const amountMinor = Number(data.amountMinor ?? 0);
  const rawReturn = String(data.returnUrl ?? "").trim();
  const validReturn = isValidPaymentReturnUrl(rawReturn) ? rawReturn : "";
  const rawBanks = Array.isArray(data.banks)
    ? (data.banks as Array<Record<string, unknown>>)
    : [];
  const primaryAccount = String(data.virtualAccountNumber ?? "").trim();
  const banks =
    rawBanks.length > 0
      ? rawBanks
      : primaryAccount
        ? [
            {
              bankName: String(data.virtualBankName ?? "PayVessel Bank"),
              accountNumber: primaryAccount,
              accountName: String(data.virtualAccountName ?? "IBKHABUDGET Merchant"),
              expireDate: String(data.accountExpiresAt ?? "")
            }
          ]
        : [];

  return {
    reference,
    trackingReference: String(data.trackingReference ?? ""),
    planCode,
    planName: String(data.planName ?? planCode),
    billingCycle: String(data.billingCycle ?? "MONTHLY"),
    amountMinor,
    amountNaira: Number((amountMinor / 100).toFixed(2)),
    currency: String(data.currency ?? "NGN"),
    verificationStatus: String(data.verificationStatus ?? "PENDING_WEBHOOK"),
    customerEmail: String(data.customerEmail ?? ""),
    customerName: String(data.customerName ?? ""),
    mode: pvConfig.mode,
    publicKey: pvConfig.publicKey,
    banks,
    returnUrl: validReturn || null,
    paidRedirectUrl: validReturn
      ? appendPaymentCallbackParams(validReturn, {
          reference,
          status: "paid",
          planCode
        })
      : null,
    cancelledRedirectUrl: validReturn
      ? appendPaymentCallbackParams(validReturn, {
          reference,
          status: "cancelled",
          planCode
        })
      : null
  };
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const reference = url.searchParams.get("reference") ?? "";
  const token = url.searchParams.get("token") ?? "";

  const auth = await authorizePaymentSessionRequest({ req, reference, token });
  if (!auth.ok) {
    if ("unconfigured" in auth && auth.unconfigured) {
      const remoteOrigin = await resolveRemotePaymentBackendOrigin(req);
      if (remoteOrigin) {
        const proxyRes = await fetch(
          `${remoteOrigin}/api/payments/session?reference=${encodeURIComponent(reference)}&token=${encodeURIComponent(token)}`,
          { cache: "no-store" }
        );
        const data = (await proxyRes.json().catch(() => ({}))) as Record<string, unknown>;
        return corsJson(data, { status: proxyRes.status });
      }
    }
    return auth.response;
  }

  const pvConfig = await getPayVesselConfig(auth.db);
  const data = auth.payDoc.data() as Record<string, unknown>;
  return corsJson({
    ok: true,
    session: buildPublicSessionView(data, pvConfig)
  });
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return corsJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const reference = String(body.reference ?? "").trim();
  const token = String(body.token ?? "").trim();

  const auth = await authorizePaymentSessionRequest({ req, reference, token });
  if (!auth.ok) {
    if ("unconfigured" in auth && auth.unconfigured) {
      const remoteOrigin = await resolveRemotePaymentBackendOrigin(req);
      if (remoteOrigin) {
        const proxyRes = await fetch(`${remoteOrigin}/api/payments/session`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: rawBody
        });
        const data = (await proxyRes.json().catch(() => ({}))) as Record<string, unknown>;
        return corsJson(data, { status: proxyRes.status });
      }
    }
    return auth.response;
  }

  const pvConfig = await getPayVesselConfig(auth.db);
  const data = auth.payDoc.data() as Record<string, unknown>;
  const existingStatus = String(data.verificationStatus ?? "");
  const view = buildPublicSessionView(data, pvConfig);

  if (existingStatus === "VERIFIED") {
    return corsJson({
      ok: true,
      verified: true,
      alreadyVerified: true,
      session: view,
      redirectUrl: view.paidRedirectUrl,
      message: "Payment verified! Returning to your workspace..."
    });
  }

  const trackingRef = String(data.trackingReference ?? "").trim();
  const providerRef = String(data.providerReference ?? "").trim();
  const candidates = Array.from(new Set([reference, trackingRef, providerRef].filter(Boolean)));

  let confirmed = {
    ok: false,
    paid: false,
    amountMinor: 0,
    transactionId: "",
    message: "Awaiting PayVessel transfer confirmation"
  };

  for (const candidate of candidates) {
    const res = await confirmPayVesselTransaction(pvConfig, candidate);
    if (res.paid) {
      confirmed = res;
      break;
    }
    confirmed = res;
  }

  if (!confirmed.paid) {
    return corsJson({
      ok: true,
      verified: false,
      session: view,
      message:
        confirmed.message ||
        "Payment not settled yet. Complete the bank transfer or card payment and check again."
    });
  }

  const expectedAmount = Number(data.amountMinor ?? 0);
  const effectivePaidMinor =
    confirmed.amountMinor > 0 ? confirmed.amountMinor : expectedAmount;

  const activation = await activateSubscriptionFromGateway({
    db: auth.db,
    provider: "PAYVESSEL",
    reference,
    trackingReference: trackingRef || undefined,
    providerTransactionId: confirmed.transactionId || reference,
    paidAmountMinor: effectivePaidMinor,
    metadataUserId: auth.uid,
    metadataPlanCode: String(data.planCode ?? "STARTER"),
    metadataBillingCycle: String(data.billingCycle ?? "MONTHLY"),
    rawGatewayMessage: confirmed.message
  });

  if (!activation.ok) {
    return corsJson(
      { error: activation.reason ?? "Unable to activate subscription." },
      { status: 400 }
    );
  }

  return corsJson({
    ok: true,
    verified: true,
    session: { ...view, verificationStatus: "VERIFIED" },
    redirectUrl: view.paidRedirectUrl,
    message: "PayVessel payment confirmed and your plan is active!"
  });
}
