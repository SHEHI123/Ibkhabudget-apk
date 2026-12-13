import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { ensureCoreSeedData } from "@/lib/firebase-admin";
import { getPayVesselConfig, maskSecret } from "@/lib/payvessel";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

function sanitizeHttpBaseUrl(raw: unknown): string {
  const val = String(raw ?? "").trim().replace(/\/+$/, "");
  if (!val) return "";
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return "";
  }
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
    grace_period_days: Number(s.gracePeriodDays ?? s.grace_period_days ?? 5),
    backup_retention_days: Number(s.backupRetentionDays ?? s.backup_retention_days ?? 30),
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

  if (guard.admin.roleCode !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "Only the Super Admin can modify critical platform configuration." },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const rawWebhookBase = String(body.webhook_base_url ?? "").trim();
  const webhookBaseUrl = sanitizeHttpBaseUrl(rawWebhookBase);
  if (rawWebhookBase && !webhookBaseUrl) {
    return NextResponse.json(
      { error: "Webhook Base URL must be a valid http:// or https:// origin." },
      { status: 400 }
    );
  }

  const rawMode = String(body.payvessel_mode ?? "LIVE").trim().toUpperCase();
  const payvesselMode = rawMode === "SANDBOX" ? "SANDBOX" : "LIVE";
  const payvesselPublicKey = String(body.payvessel_public_key ?? "").trim().slice(0, 200);
  const payvesselBusinessId = String(body.payvessel_business_id ?? "").trim().slice(0, 120);

  const updates = {
    key: "global",
    platformName: String(body.platform_name ?? "IBKHABUDGET").trim(),
    tagline: String(body.tagline ?? "SMART BUSINESS. BETTER CONTROL.").trim(),
    supportEmail: String(body.support_email ?? "support@ibkhabudget.com").trim(),
    defaultCurrency: String(body.default_currency ?? "NGN").trim().toUpperCase(),
    maintenanceMode: Boolean(body.maintenance_mode),
    allowNewRegistrations: Boolean(body.allow_new_registrations),
    payvesselEnabled: Boolean(body.payvessel_enabled ?? true),
    payvesselMode,
    payvesselPublicKey,
    payvesselBusinessId,
    webhookBaseUrl,
    autoWebhookEnabled: Boolean(body.auto_webhook_enabled ?? true),
    gracePeriodDays: Math.max(0, Math.min(30, Number(body.grace_period_days ?? 5))),
    backupRetentionDays: Math.max(7, Math.min(365, Number(body.backup_retention_days ?? 30))),
    fcmNotificationsEnabled: Boolean(body.fcm_notifications_enabled),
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
