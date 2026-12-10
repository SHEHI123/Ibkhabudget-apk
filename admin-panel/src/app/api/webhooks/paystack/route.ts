import crypto from "crypto";
import { NextResponse } from "next/server";
import { getFirebaseAdmin } from "@/lib/firebase-admin";
import { activateSubscriptionFromGateway } from "@/lib/payment-activation";

export async function POST(req: Request) {
  const secret = (process.env.PAYSTACK_SECRET_KEY ?? "").trim();
  if (!secret) {
    return NextResponse.json(
      { error: "PAYSTACK_SECRET_KEY is not configured on the server." },
      { status: 503 }
    );
  }

  const rawBody = await req.text();
  const signatureHeader = (req.headers.get("x-paystack-signature") ?? "").trim().toLowerCase();
  if (!signatureHeader) {
    return NextResponse.json({ error: "Missing x-paystack-signature header." }, { status: 401 });
  }

  const expectedDigest = crypto.createHmac("sha512", secret).update(rawBody, "utf8").digest("hex").toLowerCase();
  const sigBuf = Buffer.from(signatureHeader, "utf8");
  const expectedBuf = Buffer.from(expectedDigest, "utf8");

  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return NextResponse.json({ error: "Invalid Paystack webhook signature." }, { status: 401 });
  }

  let payload: {
    event?: string;
    data?: {
      id?: string | number;
      status?: string;
      reference?: string;
      amount?: number;
      gateway_response?: string;
      metadata?: Record<string, unknown>;
    };
  };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Malformed JSON webhook body." }, { status: 400 });
  }

  const conn = getFirebaseAdmin();
  if (!conn.configured || !conn.db) {
    return NextResponse.json({ error: "Firebase Admin is not configured." }, { status: 503 });
  }

  if (payload.event !== "charge.success" || payload.data?.status !== "success") {
    return NextResponse.json({ ok: true, ignored: true, event: payload.event ?? "unknown" });
  }

  const meta = payload.data.metadata ?? {};
  const result = await activateSubscriptionFromGateway({
    db: conn.db,
    provider: "PAYSTACK",
    reference: String(payload.data.reference ?? "").trim(),
    providerTransactionId: String(payload.data.id ?? payload.data.reference ?? ""),
    paidAmountMinor: Number(payload.data.amount ?? 0),
    metadataUserId: String(meta.userId ?? ""),
    metadataPlanCode: String(meta.planCode ?? ""),
    metadataBillingCycle: String(meta.billingCycle ?? ""),
    metadataBusinessId: String(meta.businessId ?? ""),
    rawGatewayMessage: String(payload.data.gateway_response ?? "charge.success")
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.reason ?? "Activation failed" }, { status: 400 });
  }

  return NextResponse.json(result);
}
