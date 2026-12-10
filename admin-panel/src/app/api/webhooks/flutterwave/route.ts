import crypto from "crypto";
import { NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase-admin";
import { activateSubscriptionFromGateway } from "@/lib/payment-activation";

export async function POST(req: Request) {
  const secretHash = (process.env.FLUTTERWAVE_SECRET_HASH ?? "").trim();
  if (!secretHash) {
    return NextResponse.json(
      { error: "FLUTTERWAVE_SECRET_HASH is not configured on the server." },
      { status: 503 }
    );
  }

  const incomingHash = (req.headers.get("verif-hash") ?? "").trim();
  if (!incomingHash) {
    return NextResponse.json({ error: "Missing verif-hash header." }, { status: 401 });
  }

  const incomingBuf = Buffer.from(incomingHash, "utf8");
  const expectedBuf = Buffer.from(secretHash, "utf8");
  if (incomingBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(incomingBuf, expectedBuf)) {
    return NextResponse.json({ error: "Invalid Flutterwave verif-hash." }, { status: 401 });
  }

  let payload: {
    event?: string;
    data?: {
      id?: string | number;
      tx_ref?: string;
      status?: string;
      amount?: number;
      meta?: Record<string, unknown>;
    };
    meta_data?: Record<string, unknown>;
  };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Malformed JSON webhook body." }, { status: 400 });
  }

  const conn = getFirebaseAdmin();
  if (!conn.configured || !conn.db) {
    return NextResponse.json({ error: "Firebase Admin is not configured." }, { status: 503 });
  }

  const data = payload.data;
  if (!data || String(data.status ?? "").toLowerCase() !== "successful") {
    return NextResponse.json({ ok: true, ignored: true, event: payload.event ?? "unknown" });
  }

  let reference = String(data.tx_ref ?? "").trim();
  let providerTxId = String(data.id ?? reference).trim();
  let paidAmountMinor = Math.round(Number(data.amount ?? 0) * 100);
  let meta = (data.meta ?? payload.meta_data ?? {}) as Record<string, unknown>;

  // Double-verify transaction server-to-server if FLUTTERWAVE_SECRET_KEY is configured
  const flwSecretKey = (process.env.FLUTTERWAVE_SECRET_KEY ?? "").trim();
  if (flwSecretKey && data.id) {
    const verifyRes = await fetch(
      `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(String(data.id))}/verify`,
      { headers: { Authorization: `Bearer ${flwSecretKey}` } }
    );
    const verifyJson = (await verifyRes.json()) as {
      status?: string;
      data?: {
        id?: string | number;
        tx_ref?: string;
        status?: string;
        amount?: number;
        meta?: Record<string, unknown>;
      };
    };
    if (!verifyRes.ok || verifyJson.status !== "success" || verifyJson.data?.status !== "successful") {
      return NextResponse.json(
        { error: "Flutterwave server re-verification failed." },
        { status: 400 }
      );
    }
    reference = String(verifyJson.data.tx_ref ?? reference).trim();
    providerTxId = String(verifyJson.data.id ?? providerTxId).trim();
    paidAmountMinor = Math.round(Number(verifyJson.data.amount ?? 0) * 100);
    if (verifyJson.data.meta) {
      meta = verifyJson.data.meta;
    }
  }

  const result = await activateSubscriptionFromGateway({
    db: conn.db,
    provider: "FLUTTERWAVE",
    reference,
    providerTransactionId: providerTxId,
    paidAmountMinor,
    metadataUserId: String(meta.userId ?? ""),
    metadataPlanCode: String(meta.planCode ?? ""),
    metadataBillingCycle: String(meta.billingCycle ?? ""),
    metadataBusinessId: String(meta.businessId ?? ""),
    rawGatewayMessage: String(payload.event ?? "charge.completed")
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.reason ?? "Activation failed" }, { status: 400 });
  }

  return NextResponse.json(result);
}
