import { NextResponse } from "next/server";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "tickets:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const status = (url.searchParams.get("status") ?? "ALL").toUpperCase();
  const ticketId = (url.searchParams.get("ticketId") ?? "").trim();

  if (ticketId) {
    const [ticketRes, msgsRes] = await Promise.all([
      guard.supabase.from("support_tickets").select("*").eq("id", ticketId).single(),
      guard.supabase
        .from("support_ticket_messages")
        .select("*")
        .eq("ticket_id", ticketId)
        .order("created_at", { ascending: true })
    ]);
    if (ticketRes.error) return NextResponse.json({ error: ticketRes.error.message }, { status: 404 });
    return NextResponse.json({
      ticket: ticketRes.data,
      messages: msgsRes.data ?? []
    });
  }

  let query = guard.supabase
    .from("support_tickets")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(150);

  if (status !== "ALL") query = query.eq("status", status);

  const { data: tickets, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ items: tickets ?? [] });
}

export async function POST(req: Request) {
  const guard = await requireAdminSession(req, "tickets:write");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const mode = String(body.mode ?? "REPLY").toUpperCase();

  if (mode === "CREATE") {
    const requesterName = String(body.requesterName ?? "").trim();
    const requesterEmail = String(body.requesterEmail ?? "").trim();
    const subject = String(body.subject ?? "").trim();
    const category = String(body.category ?? "GENERAL").trim().toUpperCase();
    const priority = String(body.priority ?? "MEDIUM").trim().toUpperCase();
    const message = String(body.message ?? "").trim();
    const businessId = body.businessId ? String(body.businessId).trim() : null;

    if (!requesterName || !requesterEmail || !subject || !message) {
      return NextResponse.json(
        { error: "requesterName, requesterEmail, subject, and message are required." },
        { status: 400 }
      );
    }

    const ticketNumber = `TKT-${Date.now().toString(36).toUpperCase()}`;
    const { data: created, error } = await guard.supabase
      .from("support_tickets")
      .insert({
        ticket_number: ticketNumber,
        business_id: businessId,
        requester_name: requesterName,
        requester_email: requesterEmail,
        subject,
        category,
        priority,
        status: "OPEN",
        assigned_admin_id: guard.admin.id
      })
      .select("*")
      .single();

    if (error || !created) {
      return NextResponse.json({ error: error?.message ?? "Failed to create ticket" }, { status: 500 });
    }

    await guard.supabase.from("support_ticket_messages").insert({
      ticket_id: created.id,
      sender_type: "ADMIN",
      sender_id: guard.admin.id,
      sender_name: guard.admin.fullName,
      message,
      is_internal_note: false
    });

    await writeAdminAuditLog({
      supabase: guard.supabase,
      admin: guard.admin,
      action: "SUPPORT_TICKET_CREATED",
      resourceType: "SUPPORT_TICKET",
      resourceId: created.id,
      req
    });
    return NextResponse.json({ ticket: created });
  }

  const ticketId = String(body.ticketId ?? "").trim();
  const message = String(body.message ?? "").trim();
  const isInternalNote = Boolean(body.isInternalNote);
  if (!ticketId || !message) {
    return NextResponse.json({ error: "ticketId and message are required." }, { status: 400 });
  }

  const { error: msgErr } = await guard.supabase.from("support_ticket_messages").insert({
    ticket_id: ticketId,
    sender_type: "ADMIN",
    sender_id: guard.admin.id,
    sender_name: guard.admin.fullName,
    message,
    is_internal_note: isInternalNote
  });

  if (msgErr) return NextResponse.json({ error: msgErr.message }, { status: 500 });

  await guard.supabase
    .from("support_tickets")
    .update({
      status: isInternalNote ? undefined : "WAITING_CUSTOMER",
      updated_at: new Date().toISOString()
    })
    .eq("id", ticketId);

  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request) {
  const guard = await requireAdminSession(req, "tickets:write");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const ticketId = String(body.ticketId ?? "").trim();
  const status = body.status ? String(body.status).trim().toUpperCase() : undefined;
  const priority = body.priority ? String(body.priority).trim().toUpperCase() : undefined;

  if (!ticketId) return NextResponse.json({ error: "ticketId is required." }, { status: 400 });

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (status) {
    updates.status = status;
    if (status === "RESOLVED" || status === "CLOSED") {
      updates.resolved_at = new Date().toISOString();
    }
  }
  if (priority) updates.priority = priority;

  const { error } = await guard.supabase
    .from("support_tickets")
    .update(updates)
    .eq("id", ticketId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await writeAdminAuditLog({
    supabase: guard.supabase,
    admin: guard.admin,
    action: "SUPPORT_TICKET_UPDATED",
    resourceType: "SUPPORT_TICKET",
    resourceId: ticketId,
    req,
    metadata: updates
  });

  return NextResponse.json({ ok: true });
}
