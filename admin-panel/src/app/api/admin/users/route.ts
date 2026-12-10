import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { toEpochMs, toIso, toIsoOrNull } from "@/lib/firebase-admin";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "users:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();
  const status = (url.searchParams.get("status") ?? "ALL").toUpperCase();
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") ?? 15)));

  const [usersSnap, bizSnap, subsSnap] = await Promise.all([
    guard.db.collection("users").get(),
    guard.db.collection("businesses").get(),
    guard.db.collection("subscriptions").get()
  ]);

  const bizByOwner = new Map<
    string,
    Array<{ id: string; name: string; category: string; country: string; currency_code: string }>
  >();
  for (const doc of bizSnap.docs) {
    const b = doc.data() as Record<string, unknown>;
    const ownerId = String(b.ownerUserId ?? b.owner_user_id ?? "");
    if (!ownerId) continue;
    const arr = bizByOwner.get(ownerId) ?? [];
    arr.push({
      id: doc.id,
      name: String(b.name ?? ""),
      category: String(b.category ?? "General"),
      country: String(b.country ?? "Nigeria"),
      currency_code: String(b.currencyCode ?? b.currency_code ?? "NGN")
    });
    bizByOwner.set(ownerId, arr);
  }

  const subByUser = new Map<
    string,
    { plan_code: string; status: string; renews_at: string }
  >();
  for (const doc of subsSnap.docs) {
    const s = doc.data() as Record<string, unknown>;
    const uid = String(s.userId ?? s.user_id ?? doc.id);
    if (!uid) continue;
    subByUser.set(uid, {
      plan_code: String(s.planCode ?? s.plan_code ?? "FREE"),
      status: String(s.status ?? "ACTIVE"),
      renews_at: toIso(s.renewsAt ?? s.renews_at)
    });
  }

  const dayAgoMs = Date.now() - 24 * 60 * 60 * 1000;

  let mapped = usersSnap.docs
    .map((doc) => {
      const u = doc.data() as Record<string, unknown>;
      const isSuspended = Boolean(u.suspended ?? u.is_suspended ?? false);
      const emailVerified = Boolean(u.emailVerified ?? u.email_verified ?? false);
      const fullName = String(u.fullName ?? u.full_name ?? "Owner");
      const email = String(u.email ?? "");
      const phone = String(u.phone ?? "");
      const lastLoginAt = toIsoOrNull(u.lastLoginAt ?? u.last_login_at);
      const lastSeenAt = toIsoOrNull(u.lastSeenAt ?? u.last_seen_at ?? u.updatedAt);
      const lastActivityMs = Math.max(
        toEpochMs(u.lastSeenAt ?? u.last_seen_at, 0),
        toEpochMs(u.lastLoginAt ?? u.last_login_at, 0),
        toEpochMs(u.updatedAt ?? u.updated_at, 0)
      );
      return {
        id: doc.id,
        full_name: fullName,
        email,
        phone,
        email_verified: emailVerified,
        is_suspended: isSuspended,
        last_login_at: lastLoginAt,
        last_seen_at: lastSeenAt,
        is_active_24h: !isSuspended && lastActivityMs >= dayAgoMs,
        created_at: toIso(u.createdAt ?? u.created_at),
        businesses: bizByOwner.get(doc.id) ?? [],
        subscription: subByUser.get(doc.id) ?? null,
        _sortMs: toEpochMs(u.createdAt ?? u.created_at, 0)
      };
    })
    .sort((a, b) => b._sortMs - a._sortMs);

  if (search) {
    mapped = mapped.filter(
      (u) =>
        u.full_name.toLowerCase().includes(search) ||
        u.email.toLowerCase().includes(search) ||
        u.phone.toLowerCase().includes(search)
    );
  }
  if (status === "SUSPENDED") mapped = mapped.filter((u) => u.is_suspended);
  if (status === "ACTIVE") mapped = mapped.filter((u) => !u.is_suspended);
  if (status === "VERIFIED") mapped = mapped.filter((u) => u.email_verified);
  if (status === "UNVERIFIED") mapped = mapped.filter((u) => !u.email_verified);

  const total = mapped.length;
  const from = (page - 1) * pageSize;
  const items = mapped
    .slice(from, from + pageSize)
    .map(({ _sortMs: _ignored, ...rest }) => rest);

  return NextResponse.json({ items, total, page, pageSize });
}

export async function PATCH(req: Request) {
  const guard = await requireAdminSession(req, "users:write");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const userId = String(body.userId ?? "").trim();
  const action = String(body.action ?? "").trim().toUpperCase();
  const reason = String(body.reason ?? "").trim();

  if (!userId || !action) {
    return NextResponse.json({ error: "userId and action are required." }, { status: 400 });
  }

  const userRef = guard.db.collection("users").doc(userId);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    return NextResponse.json({ error: "User record not found." }, { status: 404 });
  }

  if (action === "SUSPEND" || action === "ACTIVATE") {
    const suspend = action === "SUSPEND";
    await userRef.update({
      suspended: suspend,
      updatedAt: FieldValue.serverTimestamp()
    });

    if (guard.auth) {
      await guard.auth.updateUser(userId, { disabled: suspend }).catch(() => {});
    }

    await writeAdminAuditLog({
      db: guard.db,
      admin: guard.admin,
      action: suspend ? "USER_SUSPENDED" : "USER_REACTIVATED",
      resourceType: "USER",
      resourceId: userId,
      justification: reason,
      req
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "VERIFY_EMAIL") {
    await userRef.update({
      emailVerified: true,
      updatedAt: FieldValue.serverTimestamp()
    });

    if (guard.auth) {
      await guard.auth.updateUser(userId, { emailVerified: true }).catch(() => {});
    }

    await writeAdminAuditLog({
      db: guard.db,
      admin: guard.admin,
      action: "USER_EMAIL_VERIFIED",
      resourceType: "USER",
      resourceId: userId,
      justification: reason,
      req
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "REVOKE_SESSIONS") {
    let warning: string | undefined;
    if (guard.auth) {
      try {
        await guard.auth.revokeRefreshTokens(userId);
      } catch (err) {
        warning = err instanceof Error ? err.message : "Could not revoke Firebase Auth refresh tokens";
      }
    }
    await writeAdminAuditLog({
      db: guard.db,
      admin: guard.admin,
      action: "USER_SESSIONS_REVOKED",
      resourceType: "USER",
      resourceId: userId,
      justification: reason,
      req
    });
    return NextResponse.json({ ok: true, ...(warning ? { warning } : {}) });
  }

  return NextResponse.json({ error: `Unsupported user action: ${action}` }, { status: 400 });
}
