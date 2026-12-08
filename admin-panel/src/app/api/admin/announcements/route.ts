import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { toEpochMs, toIso } from "@/lib/firebase-admin";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "announcements:read");
  if (!guard.ok) return guard.response;

  const snap = await guard.db.collection("admin_announcements").limit(100).get();

  const items = snap.docs
    .map((doc) => {
      const a = doc.data() as Record<string, unknown>;
      return {
        id: doc.id,
        title: String(a.title ?? ""),
        message: String(a.body ?? a.message ?? ""),
        target_audience: String(a.targetAudience ?? a.targetPlan ?? "ALL_USERS"),
        channel: String(a.channel ?? "IN_APP"),
        severity: String(a.severity ?? "INFO"),
        is_active: a.isActive !== false && a.is_active !== false,
        sent_count: Number(a.sentCount ?? a.sent_count ?? 0),
        created_at: toIso(a.createdAt ?? a.created_at),
        _sortMs: toEpochMs(a.createdAt ?? a.created_at, 0)
      };
    })
    .sort((a, b) => b._sortMs - a._sortMs)
    .map(({ _sortMs: _ignored, ...rest }) => rest);

  return NextResponse.json({
    items,
    fcmConfigured: Boolean(guard.messaging)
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
  if ((channel === "PUSH_FCM" || channel === "ALL") && guard.messaging) {
    try {
      const topic =
        targetAudience === "PAID_PLANS"
          ? "ibkhabudget_paid"
          : targetAudience === "FREE_PLAN"
            ? "ibkhabudget_free"
            : "ibkhabudget_all";
      await guard.messaging.send({
        topic,
        notification: { title, body: message },
        data: { targetAudience, severity }
      });
      fcmDispatched = true;
    } catch {
      fcmDispatched = false;
    }
  }

  const docRef = guard.db.collection("admin_announcements").doc();
  const nowIso = new Date().toISOString();
  await docRef.set({
    title,
    body: message,
    message,
    targetPlan: targetAudience,
    targetAudience,
    channel,
    severity,
    deliveryStatus: "ACTIVE",
    isActive: true,
    sentCount: fcmDispatched ? 1 : 0,
    createdByAdminId: guard.admin.id,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: "ANNOUNCEMENT_PUBLISHED",
    resourceType: "ANNOUNCEMENT",
    resourceId: docRef.id,
    req,
    metadata: { targetAudience, channel, fcmDispatched }
  });

  return NextResponse.json({
    item: {
      id: docRef.id,
      title,
      message,
      target_audience: targetAudience,
      channel,
      severity,
      is_active: true,
      sent_count: fcmDispatched ? 1 : 0,
      created_at: nowIso
    },
    fcmDispatched
  });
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

  await guard.db.collection("admin_announcements").doc(id).update({
    isActive,
    deliveryStatus: isActive ? "ACTIVE" : "PAUSED",
    updatedAt: FieldValue.serverTimestamp()
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const guard = await requireAdminSession(req, "announcements:write");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const id = (url.searchParams.get("id") ?? "").trim();
  if (!id) return NextResponse.json({ error: "id query parameter is required." }, { status: 400 });

  await guard.db.collection("admin_announcements").doc(id).delete();

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: "ANNOUNCEMENT_DELETED",
    resourceType: "ANNOUNCEMENT",
    resourceId: id,
    req
  });
  return NextResponse.json({ ok: true });
}
