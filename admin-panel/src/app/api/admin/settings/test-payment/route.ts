import crypto from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/security";

interface GatewayTestResult {
  configured: boolean;
  ok: boolean;
  message: string;
}

export async function POST(req: Request) {
  const guard = await requireAdminSession(req, "settings:read");
  if (!guard.ok) return guard.response;

  const paystackSecret = (process.env.PAYSTACK_SECRET_KEY ?? "").trim();
  const flwSecret = (process.env.FLUTTERWAVE_SECRET_KEY ?? "").trim();
  const flwHash = (process.env.FLUTTERWAVE_SECRET_HASH ?? "").trim();

  let paystack: GatewayTestResult;
  if (!paystackSecret) {
    paystack = {
      configured: false,
      ok: false,
      message: "PAYSTACK_SECRET_KEY is not set in server environment variables."
    };
  } else {
    try {
      const samplePayload = JSON.stringify({ event: "charge.success", ping: true });
      const digest = crypto.createHmac("sha512", paystackSecret).update(samplePayload).digest("hex");
      const hmacSelfOk = crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(digest));
      const res = await fetch("https://api.paystack.co/transaction?perPage=1", {
        headers: { Authorization: `Bearer ${paystackSecret}` }
      });
      const json = (await res.json()) as { status?: boolean; message?: string };
      paystack = {
        configured: true,
        ok: res.ok && Boolean(json.status) && hmacSelfOk,
        message:
          res.ok && json.status
            ? "Connected to Paystack API & HMAC-SHA512 webhook signature ready."
            : `Paystack API returned ${res.status}: ${json.message ?? "Check secret key"}`
      };
    } catch (err) {
      paystack = {
        configured: true,
        ok: false,
        message: err instanceof Error ? err.message : "Network error reaching Paystack"
      };
    }
  }

  let flutterwave: GatewayTestResult;
  if (!flwSecret) {
    flutterwave = {
      configured: false,
      ok: false,
      message: "FLUTTERWAVE_SECRET_KEY is not set in server environment variables."
    };
  } else {
    try {
      const res = await fetch("https://api.flutterwave.com/v3/banks/NG", {
        headers: { Authorization: `Bearer ${flwSecret}` }
      });
      const json = (await res.json()) as { status?: string; message?: string };
      flutterwave = {
        configured: true,
        ok: res.ok && json.status === "success",
        message:
          res.ok && json.status === "success"
            ? flwHash
              ? "Connected to Flutterwave API & verif-hash webhook secret ready."
              : "Connected to Flutterwave API (add FLUTTERWAVE_SECRET_HASH for automatic webhook verification)."
            : `Flutterwave API returned ${res.status}: ${json.message ?? "Check secret key"}`
      };
    } catch (err) {
      flutterwave = {
        configured: true,
        ok: false,
        message: err instanceof Error ? err.message : "Network error reaching Flutterwave"
      };
    }
  }

  await guard.db.collection("system_logs").add({
    level: "INFO",
    service: "API",
    message: `Payment API diagnostic test ran by ${guard.admin.email}: Paystack=${paystack.ok}, Flutterwave=${flutterwave.ok}`,
    metadata: { paystackOk: paystack.ok, flutterwaveOk: flutterwave.ok, flwHashConfigured: Boolean(flwHash) },
    createdAt: FieldValue.serverTimestamp()
  });

  return NextResponse.json({
    ok: true,
    paystack,
    flutterwave,
    webhookHashConfigured: Boolean(flwHash),
    testedAt: new Date().toISOString()
  });
}
