import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import {
  confirmPayVesselTransaction,
  getPayVesselConfig,
  stripBearerPrefix,
  verifyPayVesselWebhookSignature
} from "@/lib/payvessel";
import { requireAdminSession } from "@/lib/security";
import crypto from "crypto";

export async function POST(req: Request) {
  const guard = await requireAdminSession(req, "settings:read");
  if (!guard.ok) return guard.response;

  const pv = await getPayVesselConfig(guard.db);

  let payvessel = {
    configured: Boolean(pv.apiKey && pv.apiSecret && pv.businessId),
    ok: false,
    mode: pv.mode,
    message: ""
  };

  if (!pv.apiKey || !pv.apiSecret || !pv.businessId) {
    payvessel = {
      configured: false,
      ok: false,
      mode: pv.mode,
      message:
        "Enter PayVessel API Key, Secret Key, and Business ID above and save before testing."
    };
  } else {
    const sampleBody = JSON.stringify({ event: "transaction.success", ping: true });
    const cleanSecret = stripBearerPrefix(pv.apiSecret);
    const sig = crypto
      .createHmac("sha512", cleanSecret)
      .update(sampleBody)
      .digest("hex");
    const hmacOk = verifyPayVesselWebhookSignature(sampleBody, sig, pv.apiSecret);

    const probe = await confirmPayVesselTransaction(pv, `PING_${Date.now()}`);
    const authRejected = probe.httpStatus === 401 || probe.httpStatus === 403;
    const reachable =
      !authRejected &&
      typeof probe.httpStatus === "number" &&
      probe.httpStatus > 0 &&
      probe.httpStatus < 500;

    payvessel = {
      configured: true,
      ok: hmacOk && reachable,
      mode: pv.mode,
      message:
        hmacOk && reachable
          ? `Connected to PayVessel (${pv.mode}, source: ${pv.source.apiKey}) & HMAC-SHA512 webhook verification ready.`
          : authRejected
            ? `PayVessel rejected API credentials (HTTP ${probe.httpStatus}): ${probe.message}`
            : `PayVessel check failed: ${probe.message}`
    };
  }

  await guard.db.collection("system_logs").add({
    level: payvessel.ok ? "INFO" : "WARN",
    service: "API",
    message: `PayVessel diagnostic run by ${guard.admin.email} (${pv.mode}): ok=${payvessel.ok}`,
    metadata: { ok: payvessel.ok, mode: pv.mode, configured: payvessel.configured },
    createdAt: FieldValue.serverTimestamp()
  });

  return NextResponse.json({
    ok: true,
    payvessel,
    testedAt: new Date().toISOString()
  });
}
