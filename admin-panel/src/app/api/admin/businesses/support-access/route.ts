import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { toEpochMs, toIso } from "@/lib/firebase-admin";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const action = String(body.action ?? "").trim().toUpperCase();
  const businessId = String(body.businessId ?? "").trim();

  if (!businessId || !action) {
    return NextResponse.json({ error: "businessId and action are required." }, { status: 400 });
  }

  if (action === "REQUEST_GRANT") {
    const guard = await requireAdminSession(req, "support_access:request");
    if (!guard.ok) return guard.response;

    const justification = String(body.justification ?? "").trim();
    const ticketId = body.ticketId ? String(body.ticketId).trim() : null;
    const scope = String(body.scope ?? "DIAGNOSTIC_SUMMARY").trim();
    const durationMinutes = Math.min(120, Math.max(15, Number(body.durationMinutes ?? 60)));

    if (justification.length < 10) {
      return NextResponse.json(
        { error: "Provide a clear operational justification (at least 10 characters)." },
        { status: 400 }
      );
    }

    const expiresAtMs = Date.now() + durationMinutes * 60_000;
    const expiresAtIso = new Date(expiresAtMs).toISOString();
    const isSuperAdmin = guard.admin.roleCode === "SUPER_ADMIN";

    const grantRef = guard.db.collection("controlled_support_access_grants").doc();
    const docPayload = {
      businessId,
      ticketId,
      adminUserId: guard.admin.id,
      scope,
      justification,
      approvedByOwner: false,
      approvedBySuperAdminId: isSuperAdmin ? guard.admin.id : null,
      expiresAt: expiresAtMs,
      revokedAt: null,
      createdAt: FieldValue.serverTimestamp()
    };
    await grantRef.set(docPayload);

    await writeAdminAuditLog({
      db: guard.db,
      admin: guard.admin,
      action: isSuperAdmin ? "SUPPORT_GRANT_APPROVED" : "SUPPORT_GRANT_REQUESTED",
      resourceType: "BUSINESS",
      resourceId: businessId,
      justification,
      req,
      metadata: { grantId: grantRef.id, expiresAt: expiresAtIso, scope }
    });

    return NextResponse.json({
      grant: {
        id: grantRef.id,
        business_id: businessId,
        scope,
        justification,
        approved_by_owner: false,
        approved_by_super_admin_id: isSuperAdmin ? guard.admin.id : null,
        expires_at: expiresAtIso
      }
    });
  }

  if (action === "INSPECT") {
    const guard = await requireAdminSession(req, "support_access:inspect");
    if (!guard.ok) return guard.response;

    const grantId = String(body.grantId ?? "").trim();
    if (!grantId) {
      return NextResponse.json({ error: "grantId is required to inspect." }, { status: 400 });
    }

    const grantSnap = await guard.db
      .collection("controlled_support_access_grants")
      .doc(grantId)
      .get();

    if (!grantSnap.exists) {
      return NextResponse.json({ error: "Support access grant not found." }, { status: 403 });
    }

    const grant = grantSnap.data() as Record<string, unknown>;
    const grantBizId = String(grant.businessId ?? grant.business_id ?? "");
    const approved = Boolean(
      grant.approvedByOwner ||
        grant.approved_by_owner ||
        grant.approvedBySuperAdminId ||
        grant.approved_by_super_admin_id
    );
    const expiresMs = toEpochMs(grant.expiresAt ?? grant.expires_at, 0);

    if (grantBizId !== businessId || grant.revokedAt || grant.revoked_at || expiresMs <= Date.now()) {
      return NextResponse.json(
        { error: "Support grant is expired, revoked, or does not match this business." },
        { status: 403 }
      );
    }
    if (!approved) {
      return NextResponse.json(
        { error: "Support grant requires owner or Super Admin approval before inspection." },
        { status: 403 }
      );
    }

    // Strictly aggregate non-PII diagnostic counts — never returns private ledger rows
    const [productsSnap, salesSnap, branchesSnap] = await Promise.all([
      guard.db.collection("products").where("businessId", "==", businessId).get(),
      guard.db.collection("sales").where("businessId", "==", businessId).count().get(),
      guard.db.collection("branches").where("businessId", "==", businessId).count().get()
    ]);

    const activeProductsCount = productsSnap.docs.filter((d) => d.get("archived") !== true).length;

    await writeAdminAuditLog({
      db: guard.db,
      admin: guard.admin,
      action: "SUPPORT_DIAGNOSTIC_INSPECTED",
      resourceType: "BUSINESS",
      resourceId: businessId,
      justification: String(grant.justification ?? ""),
      req,
      metadata: { grantId }
    });

    return NextResponse.json({
      summary: {
        active_products_count: activeProductsCount,
        recorded_sales_count: salesSnap.data().count,
        branches_count: branchesSnap.data().count,
        pending_sync_count: 0,
        failed_sync_count: 0,
        privacy_notice:
          "Cloud Firestore Zero-Trust isolation active: aggregate counts only; private financial records excluded.",
        expires_at: toIso(expiresMs)
      }
    });
  }

  if (action === "REVOKE_GRANT") {
    const guard = await requireAdminSession(req, "support_access:request");
    if (!guard.ok) return guard.response;

    const grantId = String(body.grantId ?? "").trim();
    const grantRef = guard.db.collection("controlled_support_access_grants").doc(grantId);
    const snap = await grantRef.get();
    if (!snap.exists || String(snap.get("businessId") ?? snap.get("business_id")) !== businessId) {
      return NextResponse.json({ error: "Support grant not found." }, { status: 404 });
    }

    await grantRef.update({ revokedAt: FieldValue.serverTimestamp() });

    await writeAdminAuditLog({
      db: guard.db,
      admin: guard.admin,
      action: "SUPPORT_GRANT_REVOKED",
      resourceType: "BUSINESS",
      resourceId: businessId,
      req,
      metadata: { grantId }
    });

    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Invalid support access action" }, { status: 400 });
}
