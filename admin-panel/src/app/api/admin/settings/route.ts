import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { ensureCoreSeedData } from "@/lib/firebase-admin";
import { getPayVesselConfig, maskSecret } from "@/lib/payvessel";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

function sanitizeHttpBaseUrl(raw: unknown): string {
  let val = String(raw ?? "").trim().replace(/\/+$/, "");
  if (!val) return "";
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(val)) {
    const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(val);
    val = `${isLocal ? "http" : "https"}://${val}`;
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) {
      return "";
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return "";
  }
}

function resolveRequestOrigin(req: Request): string {
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (fwdHost) {
    return sanitizeHttpBaseUrl(`${fwdProto}://${fwdHost}`);
  }
  return sanitizeHttpBaseUrl(req.url);
}

function clampFiniteInt(raw: unknown, fallback: number, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function mapSettingsDoc(s: Record<string, unknown>, pv: Awaited<ReturnType<typeof getPayVesselConfig>>) {
  return {
    platform_name: String(s.platformName ?? s.platform_name ?? "IBKHABUDGET"),
    tagline: String(s.tagline ?? "SMART BUSINESS. BETTER CONTROL."),
    support_email: String(s.supportEmail ?? s.support_email ?? "support@ibkhabudget.com"),
    default_currency: String(s.defaultCurrency ?? s.default_currency ?? "NGN"),
    maintenance_mode: Boolean(s.maintenanceMode ?? s.maintenance_mode ?? false),
    allow_new_registrations: Boolean(
      s.allowNewRegistrations ?? s.allow_new_registrations ?? true
    ),
    payvessel_enabled: Boolean(s.payvesselEnabled ?? s.payvessel_enabled ?? true),
    payvessel_mode: pv.mode,
    payvessel_public_key: pv.publicKey,
    payvessel_business_id: pv.businessId,
    webhook_base_url: String(s.webhookBaseUrl ?? s.webhook_base_url ?? ""),
    auto_webhook_enabled: Boolean(s.autoWebhookEnabled ?? s.auto_webhook_enabled ?? true),
    grace_period_days: clampFiniteInt(s.gracePeriodDays ?? s.grace_period_days, 5, 0, 30),
    backup_retention_days: clampFiniteInt(s.backupRetentionDays ?? s.backup_retention_days, 30, 7, 365),
    fcm_notifications_enabled: Boolean(
      s.fcmNotificationsEnabled ?? s.fcm_notifications_enabled ?? true
    )
  };
}

function buildSecretStatus(pv: Awaited<ReturnType<typeof getPayVesselConfig>>) {
  return {
    payvessel_api_key_configured: Boolean(pv.apiKey),
    payvessel_secret_key_configured: Boolean(pv.apiSecret),
    payvessel_public_key_configured: Boolean(pv.publicKey),
    payvessel_business_id_configured: Boolean(pv.businessId),
    payvessel_api_key_masked: maskSecret(pv.apiKey),
    payvessel_secret_key_masked: maskSecret(pv.apiSecret),
    source: pv.source
  };
}

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "settings:read");
  if (!guard.ok) return guard.response;

  await ensureCoreSeedData(guard.db);
  const [snap, pv] = await Promise.all([
    guard.db.collection("platform_settings").doc("global").get(),
    getPayVesselConfig(guard.db)
  ]);
  const data = (snap.data() ?? {}) as Record<string, unknown>;

  return NextResponse.json({
    settings: mapSettingsDoc(data, pv),
    secret_status: buildSecretStatus(pv)
  });
}

export async function PATCH(req: Request) {
  const guard = await requireAdminSession(req, "settings:write");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const [existingSnap, existingPv] = await Promise.all([
    guard.db.collection("platform_settings").doc("global").get(),
    getPayVesselConfig(guard.db)
  ]);
  const existingData = (existingSnap.data() ?? {}) as Record<string, unknown>;

  const hasWebhookBase = "webhook_base_url" in body;
  const rawWebhookBase = hasWebhookBase
    ? String(body.webhook_base_url ?? "").trim()
    : String(existingData.webhookBaseUrl ?? existingData.webhook_base_url ?? "").trim();
  const parsedWebhookBase = rawWebhookBase ? sanitizeHttpBaseUrl(rawWebhookBase) : "";
  if (rawWebhookBase && !parsedWebhookBase) {
    return NextResponse.json(
      {
        error:
          "Webhook Base URL must be a valid domain or https:// URL (e.g. https://admin.ibkhabudget.com)."
      },
      { status: 400 }
    );
  }
  const webhookBaseUrl = parsedWebhookBase || resolveRequestOrigin(req);

  const rawMode = String(body.payvessel_mode ?? existingPv.mode ?? "LIVE").trim().toUpperCase();
  const payvesselMode = rawMode === "SANDBOX" ? "SANDBOX" : "LIVE";
  const payvesselPublicKey =
    "payvessel_public_key" in body
      ? String(body.payvessel_public_key ?? "").trim().slice(0, 200)
      : existingPv.publicKey;
  const payvesselBusinessId =
    "payvessel_business_id" in body
      ? String(body.payvessel_business_id ?? "").trim().slice(0, 120)
      : existingPv.businessId;

  const updates = {
    key: "global",
    platformName:
      String(body.platform_name ?? existingData.platformName ?? "IBKHABUDGET").trim() ||
      "IBKHABUDGET",
    tagline:
      String(body.tagline ?? existingData.tagline ?? "SMART BUSINESS. BETTER CONTROL.").trim() ||
      "SMART BUSINESS. BETTER CONTROL.",
    supportEmail:
      String(body.support_email ?? existingData.supportEmail ?? "support@ibkhabudget.com").trim() ||
      "support@ibkhabudget.com",
    defaultCurrency:
      String(body.default_currency ?? existingData.defaultCurrency ?? "NGN")
        .trim()
        .toUpperCase() || "NGN",
    maintenanceMode:
      "maintenance_mode" in body
        ? Boolean(body.maintenance_mode)
        : Boolean(existingData.maintenanceMode ?? false),
    allowNewRegistrations:
      "allow_new_registrations" in body
        ? Boolean(body.allow_new_registrations)
        : Boolean(existingData.allowNewRegistrations ?? true),
    payvesselEnabled:
      "payvessel_enabled" in body
        ? Boolean(body.payvessel_enabled)
        : Boolean(existingData.payvesselEnabled ?? true),
    payvesselMode,
    payvesselPublicKey,
    payvesselBusinessId,
    webhookBaseUrl,
    autoWebhookEnabled:
      "auto_webhook_enabled" in body
        ? Boolean(body.auto_webhook_enabled)
        : Boolean(existingData.autoWebhookEnabled ?? true),
    gracePeriodDays: clampFiniteInt(
      body.grace_period_days ?? existingData.gracePeriodDays,
      5,
      0,
      30
    ),
    backupRetentionDays: clampFiniteInt(
      body.backup_retention_days ?? existingData.backupRetentionDays,
      30,
      7,
      365
    ),
    fcmNotificationsEnabled:
      "fcm_notifications_enabled" in body
        ? Boolean(body.fcm_notifications_enabled)
        : Boolean(existingData.fcmNotificationsEnabled ?? true),
    updatedBy: guard.admin.id,
    updatedAt: FieldValue.serverTimestamp()
  };

  await guard.db.collection("platform_settings").doc("global").set(updates, { merge: true });

  const newApiKey = String(body.payvessel_api_key ?? "").trim().slice(0, 240);
  const newApiSecret = String(body.payvessel_secret_key ?? "").trim().slice(0, 240);

  const secretUpdates: Record<string, unknown> = {
    mode: payvesselMode,
    publicKey: payvesselPublicKey,
    businessId: payvesselBusinessId,
    updatedBy: guard.admin.id,
    updatedAt: FieldValue.serverTimestamp()
  };
  if (newApiKey) secretUpdates.apiKey = newApiKey;
  if (newApiSecret) secretUpdates.apiSecret = newApiSecret;

  await guard.db
    .collection("admin_secrets")
    .doc("payvessel")
    .set(secretUpdates, { merge: true });

  if (webhookBaseUrl) {
    await guard.db
      .collection("public_site_config")
      .doc("homepage")
      .set(
        {
          publicPaymentBaseUrl: webhookBaseUrl,
          payvesselEnabled: updates.payvesselEnabled,
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
  }

  const pv = await getPayVesselConfig(guard.db);

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: "PLATFORM_SETTINGS_UPDATED",
    resourceType: "PLATFORM_SETTINGS",
    resourceId: "global",
    req,
    metadata: {
      payvesselEnabled: updates.payvesselEnabled,
      payvesselMode,
      payvesselBusinessIdUpdated: Boolean(payvesselBusinessId),
      payvesselApiKeyUpdated: Boolean(newApiKey),
      payvesselSecretKeyUpdated: Boolean(newApiSecret),
      webhookBaseUrl
    }
  });

  return NextResponse.json({
    settings: mapSettingsDoc(updates, pv),
    secret_status: buildSecretStatus(pv)
  });
}
