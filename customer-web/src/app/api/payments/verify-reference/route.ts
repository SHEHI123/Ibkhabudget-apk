import { corsJson, corsPreflight } from "@/lib/cors";
import { getFirebaseAdmin } from "@/lib/firebase-admin";
import { activateSubscriptionFromGateway } from "@/lib/payment-activation";
import { resolveRemotePaymentBackendOrigin } from "@/lib/payment-proxy";
import { confirmPayVesselTransaction, getPayVesselConfig } from "@/lib/payvessel";

export async function OPTIONS() {
  return corsPreflight();
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  const conn = getFirebaseAdmin();

  if (!conn.configured || !conn.db || !conn.auth) {
    const remoteOrigin = await resolveRemotePaymentBackendOrigin(req);
    if (remoteOrigin) {
      try {
        const proxyRes = await fetch(`${remoteOrigin}/api/payments/verify-reference`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(req.headers.get("authorization")
              ? { Authorization: req.headers.get("authorization") as string }
              : {})
          },
          body: rawBody
        });
        const data = (await proxyRes.json().catch(() => ({}))) as Record<string, unknown>;
        return corsJson(data, { status: proxyRes.status });
      } catch (err) {
        return corsJson(
          {
            error:
              err instanceof Error
                ? `Payment verification unreachable: ${err.message}`
                : "Payment verification unreachable."
          },
          { status: 502 }
        );
      }
    }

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
  try {
    const decoded = await conn.auth.verifyIdToken(idToken);
    uid = decoded.uid;
  } catch {
    return corsJson(
      { error: "Invalid or expired Firebase authentication token." },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return corsJson({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const reference = String(body.reference ?? "").trim();
  if (!reference) {
    return corsJson({ error: "Payment reference is required." }, { status: 400 });
  }

  const payQuery = await conn.db
    .collection("subscription_payments")
    .where("userId", "==", uid)
    .where("reference", "==", reference)
    .limit(1)
    .get();

  if (payQuery.empty) {
    return corsJson(
      { error: "No matching PayVessel payment attempt was found for this account." },
      { status: 404 }
    );
  }

  const payDoc = payQuery.docs[0];
  const payData = payDoc.data() as Record<string, unknown>;
  const existingStatus = String(payData.verificationStatus ?? "");

  if (existingStatus === "VERIFIED") {
    return corsJson({
      ok: true,
      verified: true,
      alreadyVerified: true,
      planCode: String(payData.planCode ?? ""),
      message: "Payment is already verified and your plan is active."
    });
  }

  const pvConfig = await getPayVesselConfig(conn.db);
  const trackingRef = String(payData.trackingReference ?? "").trim();
  const providerRef = String(payData.providerReference ?? "").trim();
  const candidates = Array.from(
    new Set([reference, trackingRef, providerRef].filter(Boolean))
  );

  let confirmed = {
    ok: false,
    paid: false,
    amountMinor: 0,
    transactionId: "",
    message: "Pending transfer confirmation"
  };

  for (const refCandidate of candidates) {
    const res = await confirmPayVesselTransaction(pvConfig, refCandidate);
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
      message:
        confirmed.message ||
        "Transfer not yet settled by PayVessel. If you just paid, wait 10–20 seconds and tap Verify again."
    });
  }

  const expectedAmount = Number(payData.amountMinor ?? 0);
  const effectivePaidMinor =
    confirmed.amountMinor > 0 ? confirmed.amountMinor : expectedAmount;

  const activation = await activateSubscriptionFromGateway({
    db: conn.db,
    provider: "PAYVESSEL",
    reference,
    trackingReference: trackingRef || undefined,
    providerTransactionId: confirmed.transactionId || reference,
    paidAmountMinor: effectivePaidMinor,
    metadataUserId: uid,
    metadataPlanCode: String(payData.planCode ?? "STARTER"),
    metadataBillingCycle: String(payData.billingCycle ?? "MONTHLY"),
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
    planCode: activation.planCode ?? String(payData.planCode ?? ""),
    message: "PayVessel payment confirmed and your subscription is now active."
  });
}
