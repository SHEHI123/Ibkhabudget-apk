import { NextResponse } from "next/server";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "settings:read");
  if (!guard.ok) return guard.response;

  const { data, error } = await guard.supabase
    .from("platform_settings")
    .select("*")
    .eq("key", "global")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ settings: data });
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

  const updates = {
    platform_name: String(body.platform_name ?? "IBKHABUDGET").trim(),
    tagline: String(body.tagline ?? "SMART BUSINESS. BETTER CONTROL.").trim(),
    support_email: String(body.support_email ?? "support@ibkhabudget.com").trim(),
    default_currency: String(body.default_currency ?? "NGN").trim().toUpperCase(),
    maintenance_mode: Boolean(body.maintenance_mode),
    allow_new_registrations: Boolean(body.allow_new_registrations),
    paystack_enabled: Boolean(body.paystack_enabled),
    flutterwave_enabled: Boolean(body.flutterwave_enabled),
    grace_period_days: Math.max(0, Math.min(30, Number(body.grace_period_days ?? 5))),
    backup_retention_days: Math.max(7, Math.min(365, Number(body.backup_retention_days ?? 30))),
    fcm_notifications_enabled: Boolean(body.fcm_notifications_enabled),
    updated_by: guard.admin.id,
    updated_at: new Date().toISOString()
  };

  const { data, error } = await guard.supabase
    .from("platform_settings")
    .update(updates)
    .eq("key", "global")
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await writeAdminAuditLog({
    supabase: guard.supabase,
    admin: guard.admin,
    action: "PLATFORM_SETTINGS_UPDATED",
    resourceType: "PLATFORM_SETTINGS",
    resourceId: "global",
    req,
    metadata: updates
  });

  return NextResponse.json({ settings: data });
}
