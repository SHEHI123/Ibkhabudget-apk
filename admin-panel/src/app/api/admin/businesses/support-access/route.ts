import { NextResponse } from "next/server";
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

    const expiresAt = new Date(Date.now() + durationMinutes * 60_000).toISOString();
    const isSuperAdmin = guard.admin.roleCode === "SUPER_ADMIN";

    const { data: grant, error } = await guard.supabase
      .from("controlled_support_access_grants")
      .insert({
        business_id: businessId,
        ticket_id: ticketId,
        admin_user_id: guard.admin.id,
        scope,
        justification,
        approved_by_owner: false,
        approved_by_super_admin_id: isSuperAdmin ? guard.admin.id : null,
        expires_at: expiresAt
      })
      .select("*")
      .single();

    if (error || !grant) {
      return NextResponse.json({ error: error?.message ?? "Failed to create grant" }, { status: 500 });
    }

    await writeAdminAuditLog({
      supabase: guard.supabase,
      admin: guard.admin,
      action: isSuperAdmin ? "SUPPORT_GRANT_APPROVED" : "SUPPORT_GRANT_REQUESTED",
      resourceType: "BUSINESS",
      resourceId: businessId,
      justification,
      req,
      metadata: { grantId: grant.id, expiresAt, scope }
    });

    return NextResponse.json({ grant });
  }

  if (action === "INSPECT") {
    const guard = await requireAdminSession(req, "support_access:inspect");
    if (!guard.ok) return guard.response;

    const grantId = String(body.grantId ?? "").trim();
    if (!grantId) {
      return NextResponse.json({ error: "grantId is required to inspect." }, { status: 400 });
    }

    const { data, error } = await guard.supabase.rpc("admin_get_business_support_summary", {
      p_business_id: businessId,
      p_grant_id: grantId,
      p_admin_user_id: guard.admin.id
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }

    return NextResponse.json({ summary: data });
  }

  if (action === "REVOKE_GRANT") {
    const guard = await requireAdminSession(req, "support_access:request");
    if (!guard.ok) return guard.response;

    const grantId = String(body.grantId ?? "").trim();
    const { error } = await guard.supabase
      .from("controlled_support_access_grants")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", grantId)
      .eq("business_id", businessId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await writeAdminAuditLog({
      supabase: guard.supabase,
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
