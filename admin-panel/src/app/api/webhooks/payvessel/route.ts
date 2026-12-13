import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase-admin";
import { activateSubscriptionFromGateway } from "@/lib/payment-activation";
import {
  confirmPayVesselTransaction,
  getPayVesselConfig,
  verifyPayVesselWebhookSignature
} from "@/lib/payvessel";

const TRUSTED_PAYVESSEL_IPS = new Set(["3.255.23.38", "162.246.254.36"]);

export async function POST(req: Request) {
  const conn = getFirebaseAdmin();
  if (!conn.configured || !conn.db) {
    return NextResponse.json(
      { error: "Firebase Admin is not configured on the server." },
      { status: 503 }
    );
  }

  const pvConfig = await getPayVesselConfig(conn.db);
  if (!pvConfig.apiSecret) {
    return NextResponse.json(
      { error: "PayVessel secret key is not configured on the server." },
      { status: 503 }
    );
  }

  const signatureHeader = (
    req.headers.get("payvessel-http-signature") ??
    req.headers.get("http_payvessel_http_signature") ??
    ""
  ).trim();

  if (!signatureHeader) {
    return NextResponse.json(
      { error: "Missing PAYVESSEL-HTTP-SIGNATURE header." },
      { status: 401 }
    );
  }

  const rawBody = await req.text();
  if (!verifyPayVesselWebhookSignature(rawBody, signatureHeader, pvConfig.apiSecret)) {
    return NextResponse.json(
      { error: "Invalid PayVessel HMAC-SHA512 webhook signature." },
      { status: 401 }
    );
  }

  const sourceIp = (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    ""
  ).trim();

  if (sourceIp && !TRUSTED_PAYVESSEL_IPS.has(sourceIp) && pvConfig.mode === "LIVE") {
    await conn.db.collection("system_logs").add({
      level: "WARN",
      service: "PAYVESSEL_WEBHOOK",
      message: `PayVessel webhook signed validly from non-standard IP ${sourceIp}.`,
      createdAt: FieldValue.serverTimestamp()
    });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON webhook body." }, { status: 400 });
  }

  const eventName = String(payload.event ?? payload.type ?? "").toLowerCase();
  const txObj = (
    typeof payload.transaction === "object" && payload.transaction !== null
      ? payload.transaction
      : typeof payload.data === "object" && payload.data !== null
        ? payload.data
        : payload
  ) as Record<string, unknown>;
  const orderObj = (
    typeof payload.order === "object" && payload.order !== null ? payload.order : {}
  ) as Record<string, unknown>;
  const vaObj = (
    typeof payload.virtualAccount === "object" && payload.virtualAccount !== null
      ? payload.virtualAccount
      : typeof payload.customer === "object" && payload.customer !== null
        ? payload.customer
        : {}
  ) as Record<string, unknown>;

  const isSuccessEvent =
    eventName === "transaction.success" ||
    eventName === "reserved_account.credit" ||
    String(txObj.status ?? "").toUpperCase() === "SUCCESS" ||
    String(payload.message ?? "").toLowerCase() === "success";

  if (!isSuccessEvent) {
    return NextResponse.json({ ok: true, ignored: true, event: eventName });
  }

  const reference = String(
    txObj.reference ??
      orderObj.reference ??
      payload.reference ??
      ""
  ).trim();
  const trackingReference = String(
    orderObj.trackingReference ??
      txObj.trackingReference ??
      vaObj.trackingReference ??
      payload.trackingReference ??
      ""
  ).trim();
  const virtualAccountNumber = String(
    vaObj.virtualAccountNumber ??
      vaObj.accountNumber ??
      txObj.virtualAccountNumber ??
      payload.virtualAccountNumber ??
      ""
  ).trim();
  const providerTxId = String(
    txObj.reference ?? txObj.sessionid ?? txObj.id ?? payload.id ?? reference
  ).trim();

  const rawAmountNaira = Number(
    orderObj.amount ?? txObj.amount ?? payload.amount ?? 0
  );
  let paidAmountMinor =
    Number.isFinite(rawAmountNaira) && rawAmountNaira > 0
      ? Math.round(rawAmountNaira * 100)
      : 0;

  // Double-check against PayVessel Confirm endpoint when reference exists
  if (reference && pvConfig.apiKey) {
    const confirm = await confirmPayVesselTransaction(pvConfig, reference);
    if (confirm.ok && !confirm.paid) {
      return NextResponse.json(
        { error: "PayVessel confirm check did not report completed payment." },
        { status: 400 }
      );
    }
    if (confirm.paid && confirm.amountMinor > 0) {
      paidAmountMinor = confirm.amountMinor;
    }
  }

  const meta = (
    typeof payload.metadata === "object" && payload.metadata !== null
      ? payload.metadata
      : typeof txObj.metadata === "object" && txObj.metadata !== null
        ? txObj.metadata
        : {}
  ) as Record<string, unknown>;

  const result = await activateSubscriptionFromGateway({
    db: conn.db,
    provider: "PAYVESSEL",
    reference,
    trackingReference,
    virtualAccountNumber,
    providerTransactionId: providerTxId,
    paidAmountMinor,
    metadataUserId: String(meta.userId ?? ""),
    metadataPlanCode: String(meta.planCode ?? ""),
    metadataBillingCycle: String(meta.billingCycle ?? ""),
    metadataBusinessId: String(meta.businessId ?? ""),
    rawGatewayMessage: String(payload.message ?? eventName)
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.reason ?? "Could not match payment" },
      { status: 422 }
    );
  }

  return NextResponse.json({
    ok: true,
    alreadyVerified: Boolean(result.alreadyVerified),
    paymentId: result.paymentId
  });
}
