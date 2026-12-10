import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { ensureCoreSeedData } from "@/lib/firebase-admin";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

function getSecretStatus() {
  return {
    paystack_secret_configured: Boolean((process.env.PAYSTACK_SECRET_KEY ?? "").trim()),
    flutterwave_secret_configured: Boolean((process.env.FLUTTERWAVE_SECRET_KEY ?? "").trim()),
    flutterwave_hash_configured: Boolean((process.env.FLUTTERWAVE_SECRET_HASH ?? "").trim())
  };
}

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

function mapSettingsDoc(s: Record<string, unknown>) {
  return {
    platform_name: String(s.platformName ?? s.platform_name ?? "IBKHABUDGET"),
    tagline: String(s.tagline ?? "SMART BUSINESS. BETTER CONTROL."),
    support_email: String(s.supportEmail ?? s.support_email ?? "support@ibkhabudget.com"),
    default_currency: String(s.defaultCurrency ?? s.default_currency ?? "NGN"),
    maintenance_mode: Boolean(s.maintenanceMode ?? s.maintenance_mode ?? false),
    allow_new_registrations: Boolean(
      s.allowNewRegistrations ?? s.allow_new_registrations ?? true
    ),
    paystack_enabled: Boolean(s.paystackEnabled ?? s.paystack_enabled ?? true),
    flutterwave_enabled: Boolean(s.flutterwaveEnabled ?? s.flutterwave_enabled ?? true),
    paystack_public_key: String(s.paystackPublicKey ?? s.paystack_public_key ?? ""),
    flutterwave_public_key: String(s.flutterwavePublicKey ?? s.flutterwave_public_key ?? ""),
    webhook_base_url: String(s.webhookBaseUrl ?? s.webhook_base_url ?? ""),
    auto_webhook_enabled: Boolean(s.autoWebhookEnabled ?? s.auto_webhook_enabled ?? true),
    grace_period_days: Number(s.gracePeriodDays ?? s.grace_period_days ?? 5),
    backup_retention_days: Number(s.backupRetentionDays ?? s.backup_retention_days ?? 30),
    fcm_notifications_enabled: Boolean(
      s.fcmNotificationsEnabled ?? s.fcm_notifications_enabled ?? true
    )
  };
}

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "settings:read");
  if (!guard.ok) return guard.response;

  await ensureCoreSeedData(guard.db);
  const snap = await guard.db.collection("platform_settings").doc("global").get();
  const data = (snap.data() ?? {}) as Record<string, unknown>;

  return NextResponse.json({
    settings: mapSettingsDoc(data),
    secret_status: getSecretStatus()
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

  const updates = {
    key: "global",
    platformName: String(body.platform_name ?? "IBKHABUDGET").trim(),
    tagline: String(body.tagline ?? "SMART BUSINESS. BETTER CONTROL.").trim(),
    supportEmail: String(body.support_email ?? "support@ibkhabudget.com").trim(),
    defaultCurrency: String(body.default_currency ?? "NGN").trim().toUpperCase(),
    maintenanceMode: Boolean(body.maintenance_mode),
    allowNewRegistrations: Boolean(body.allow_new_registrations),
    paystackEnabled: Boolean(body.paystack_enabled),
    flutterwaveEnabled: Boolean(body.flutterwave_enabled),
    paystackPublicKey: String(body.paystack_public_key ?? "").trim().slice(0, 160),
    flutterwavePublicKey: String(body.flutterwave_public_key ?? "").trim().slice(0, 160),
    webhookBaseUrl,
    autoWebhookEnabled: Boolean(body.auto_webhook_enabled ?? true),
    gracePeriodDays: Math.max(0, Math.min(30, Number(body.grace_period_days ?? 5))),
    backupRetentionDays: Math.max(7, Math.min(365, Number(body.backup_retention_days ?? 30))),
    fcmNotificationsEnabled: Boolean(body.fcm_notifications_enabled),
    updatedBy: guard.admin.id,
    updatedAt: FieldValue.serverTimestamp()
  };

  await guard.db.collection("platform_settings").doc("global").set(updates, { merge: true });

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: "PLATFORM_SETTINGS_UPDATED",
    resourceType: "PLATFORM_SETTINGS",
    resourceId: "global",
    req,
    metadata: updates
  });

  return NextResponse.json({
    settings: mapSettingsDoc(updates),
    secret_status: getSecretStatus()
  });
}
