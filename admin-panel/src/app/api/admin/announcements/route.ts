import { NextResponse } from "next/server";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "announcements:read");
  if (!guard.ok) return guard.response;

  const { data, error } = await guard.supabase
    .from("admin_announcements")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    items: data ?? [],
    fcmConfigured: Boolean((process.env.FCM_SERVER_KEY ?? "").trim())
  });
}

export async function POST(req: Request) {
  const guard = await requireAdminSession(req, "announcements:write");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const title = String(body.title ?? "").trim();
  const message = String(body.message ?? "").trim();
  const targetAudience = String(body.targetAudience ?? "ALL_USERS").trim().toUpperCase();
  const channel = String(body.channel ?? "IN_APP").trim().toUpperCase();
  const severity = String(body.severity ?? "INFO").trim().toUpperCase();

  if (!title || !message) {
    return NextResponse.json({ error: "Title and message are required." }, { status: 400 });
  }

  let fcmDispatched = false;
  const fcmKey = (process.env.FCM_SERVER_KEY ?? "").trim();
  if ((channel === "PUSH_FCM" || channel === "ALL") && fcmKey) {
    try {
      const topic =
        targetAudience === "PAID_PLANS"
          ? "ibkhabudget_paid"
          : targetAudience === "FREE_PLAN"
            ? "ibkhabudget_free"
            : "ibkhabudget_all";
      const pushRes = await fetch("https://fcm.googleapis.com/fcm/send", {
        method: "POST",
        headers: {
          Authorization: `key=${fcmKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          to: `/topics/${topic}`,
          notification: { title, body: message },
          data: { targetAudience, severity }
        })
      });
      fcmDispatched = pushRes.ok;
    } catch {
      fcmDispatched = false;
    }
  }

  const { data: created, error } = await guard.supabase
    .from("admin_announcements")
    .insert({
      title,
      message,
      target_audience: targetAudience,
      channel,
      severity,
      is_active: true,
      sent_count: fcmDispatched ? 1 : 0
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await writeAdminAuditLog({
    supabase: guard.supabase,
    admin: guard.admin,
    action: "ANNOUNCEMENT_PUBLISHED",
    resourceType: "ANNOUNCEMENT",
    resourceId: created.id,
    req,
    metadata: { targetAudience, channel, fcmDispatched }
  });

  return NextResponse.json({ item: created, fcmDispatched });
}

export async function PATCH(req: Request) {
  const guard = await requireAdminSession(req, "announcements:write");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const id = String(body.id ?? "").trim();
  const isActive = Boolean(body.isActive);
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });

  const { error } = await guard.supabase
    .from("admin_announcements")
    .update({ is_active: isActive })
    .eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const guard = await requireAdminSession(req, "announcements:write");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const id = (url.searchParams.get("id") ?? "").trim();
  if (!id) return NextResponse.json({ error: "id query parameter is required." }, { status: 400 });

  const { error } = await guard.supabase.from("admin_announcements").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await writeAdminAuditLog({
    supabase: guard.supabase,
    admin: guard.admin,
    action: "ANNOUNCEMENT_DELETED",
    resourceType: "ANNOUNCEMENT",
    resourceId: id,
    req
  });
  return NextResponse.json({ ok: true });
}
