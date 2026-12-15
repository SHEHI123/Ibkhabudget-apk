import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { toEpochMs, toIso } from "@/lib/firebase-admin";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

function collectUserTokens(userData: Record<string, unknown>): string[] {
  const tokens = new Set<string>();
  const single = typeof userData.fcmToken === "string" ? userData.fcmToken.trim() : "";
  if (single) tokens.add(single);
  if (Array.isArray(userData.fcmTokens)) {
    for (const item of userData.fcmTokens) {
      if (typeof item === "string" && item.trim()) {
        tokens.add(item.trim());
      }
    }
  }
  return Array.from(tokens);
}

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "announcements:read");
  if (!guard.ok) return guard.response;

  const [snap, usersSnap] = await Promise.all([
    guard.db.collection("admin_announcements").limit(100).get(),
    guard.db.collection("users").get()
  ]);

  let registeredDevicesCount = 0;
  for (const userDoc of usersSnap.docs) {
    registeredDevicesCount += collectUserTokens(userDoc.data() as Record<string, unknown>).length;
  }

  const items = snap.docs
    .map((doc) => {
      const a = doc.data() as Record<string, unknown>;
      return {
        id: doc.id,
        title: String(a.title ?? ""),
        message: String(a.body ?? a.message ?? ""),
        target_audience: String(a.targetAudience ?? a.targetPlan ?? "ALL_USERS"),
        channel: String(a.channel ?? "ALL"),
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
    fcmConfigured: Boolean(guard.messaging),
    registeredDevicesCount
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
  const channel = String(body.channel ?? "ALL").trim().toUpperCase();
  const severity = String(body.severity ?? "INFO").trim().toUpperCase();

  if (!title || !message) {
    return NextResponse.json({ error: "Title and message are required." }, { status: 400 });
  }

  const docRef = guard.db.collection("admin_announcements").doc();
  const announcementId = docRef.id;

  let fcmDispatched = false;
  let deliveredCount = 0;
  let targetedTokens = 0;

  if ((channel === "PUSH_FCM" || channel === "ALL") && guard.messaging) {
    try {
      const [usersSnap, subsSnap] = await Promise.all([
        guard.db.collection("users").get(),
        targetAudience === "ALL_USERS"
          ? Promise.resolve(null)
          : guard.db.collection("subscriptions").get()
      ]);

      const subByUser = new Map<string, Record<string, unknown>>();
      if (subsSnap) {
        for (const sDoc of subsSnap.docs) {
          const s = sDoc.data() as Record<string, unknown>;
          const uid = String(s.userId ?? sDoc.id);
          subByUser.set(uid, s);
        }
      }

      const nowMs = Date.now();
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
      const tokenOwners = new Map<string, Set<string>>();

      for (const uDoc of usersSnap.docs) {
        const uData = uDoc.data() as Record<string, unknown>;
        if (uData.suspended === true) continue;

        const sub = subByUser.get(uDoc.id);
        const planCode = String(sub?.planCode ?? "FREE").toUpperCase();
        const endsAtMs = toEpochMs(sub?.endsAt ?? sub?.currentPeriodEnd, 0);

        const matches =
          targetAudience === "ALL_USERS"
            ? true
            : targetAudience === "FREE_PLAN"
              ? planCode === "FREE"
              : targetAudience === "PAID_PLANS"
                ? planCode !== "FREE"
                : targetAudience === "EXPIRING_SOON"
                  ? planCode !== "FREE" && endsAtMs > nowMs && endsAtMs - nowMs <= sevenDaysMs
                  : true;

        if (!matches) continue;

        for (const token of collectUserTokens(uData)) {
          if (!tokenOwners.has(token)) {
            tokenOwners.set(token, new Set());
          }
          tokenOwners.get(token)!.add(uDoc.id);
        }
      }

      const allTokens = Array.from(tokenOwners.keys());
      targetedTokens = allTokens.length;

      const androidConfig = {
        priority: "high" as const,
        notification: {
          channelId: "ibkha_admin_broadcasts",
          sound: "default",
          tag: announcementId
        }
      };

      const dataPayload = {
        announcementId,
        targetAudience,
        severity,
        title,
        body: message
      };

      // 1) Topic broadcast reaches topic subscribers immediately even across cold installs
      if (targetAudience !== "EXPIRING_SOON") {
        const topic =
          targetAudience === "PAID_PLANS"
            ? "ibkhabudget_paid"
            : targetAudience === "FREE_PLAN"
              ? "ibkhabudget_free"
              : "ibkhabudget_all";
        await guard.messaging
          .send({
            topic,
            notification: { title, body: message },
            data: dataPayload,
            android: androidConfig
          })
          .then(() => {
            fcmDispatched = true;
          })
          .catch(() => {});
      }

      // 2) Multicast directly to registered Android user FCM tokens (and prune expired tokens)
      const invalidTokens: string[] = [];
      for (let i = 0; i < allTokens.length; i += 500) {
        const chunk = allTokens.slice(i, i + 500);
        const batchRes = await guard.messaging.sendEachForMulticast({
          tokens: chunk,
          notification: { title, body: message },
          data: dataPayload,
          android: androidConfig
        });
        deliveredCount += batchRes.successCount;
        if (batchRes.successCount > 0) {
          fcmDispatched = true;
        }
        batchRes.responses.forEach((resp, idx) => {
          const code = resp.error?.code ?? "";
          if (
            code === "messaging/registration-token-not-registered" ||
            code === "messaging/invalid-registration-token" ||
            code === "messaging/invalid-argument"
          ) {
            invalidTokens.push(chunk[idx]);
          }
        });
      }

      if (invalidTokens.length > 0) {
        const batch = guard.db.batch();
        const userUpdates = new Map<string, string[]>();
        for (const badToken of invalidTokens) {
          const owners = tokenOwners.get(badToken);
          if (!owners) continue;
          for (const uid of owners) {
            const list = userUpdates.get(uid) ?? [];
            list.push(badToken);
            userUpdates.set(uid, list);
          }
        }
        for (const [uid, badList] of userUpdates.entries()) {
          batch.update(guard.db.collection("users").doc(uid), {
            fcmTokens: FieldValue.arrayRemove(...badList)
          });
        }
        await batch.commit().catch(() => {});
      }
    } catch {
      fcmDispatched = false;
    }
  }

  const nowIso = new Date().toISOString();
  const effectiveSentCount = deliveredCount > 0 ? deliveredCount : fcmDispatched ? 1 : 0;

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
    sentCount: effectiveSentCount,
    targetedDevices: targetedTokens,
    createdByAdminId: guard.admin.id,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: "ANNOUNCEMENT_PUBLISHED",
    resourceType: "ANNOUNCEMENT",
    resourceId: announcementId,
    req,
    metadata: { targetAudience, channel, fcmDispatched, deliveredCount, targetedTokens }
  });

  return NextResponse.json({
    item: {
      id: announcementId,
      title,
      message,
      target_audience: targetAudience,
      channel,
      severity,
      is_active: true,
      sent_count: effectiveSentCount,
      created_at: nowIso
    },
    fcmDispatched,
    deliveredCount,
    targetedTokens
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
