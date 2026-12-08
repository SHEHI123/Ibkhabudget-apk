import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { toEpochMs, toIso } from "@/lib/firebase-admin";
import { requireAdminSession, writeAdminAuditLog } from "@/lib/security";

function mapTicketDoc(
  docId: string,
  t: Record<string, unknown>,
  userNameMap?: Map<string, string>
) {
  const userId = String(t.userId ?? t.user_id ?? "");
  const requesterName = String(
    t.requesterName ??
      t.requester_name ??
      (userId ? userNameMap?.get(userId) : undefined) ??
      "Mobile User"
  );
  const requesterEmail = String(
    t.requesterEmail ?? t.requester_email ?? t.userEmail ?? ""
  );
  return {
    id: docId,
    ticket_number: String(
      t.ticketNumber ?? t.ticket_number ?? `TKT-${docId.slice(0, 6).toUpperCase()}`
    ),
    business_id: (t.businessId ?? t.business_id ?? null) as string | null,
    requester_name: requesterName,
    requester_email: requesterEmail,
    subject: String(t.subject ?? "Support Request"),
    category: String(t.category ?? "GENERAL"),
    priority: String(t.priority ?? "NORMAL"),
    status: String(t.status ?? "OPEN"),
    created_at: toIso(t.createdAt ?? t.created_at),
    updated_at: toIso(t.updatedAt ?? t.updated_at)
  };
}

export async function GET(req: Request) {
  const guard = await requireAdminSession(req, "tickets:read");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const status = (url.searchParams.get("status") ?? "ALL").toUpperCase();
  const ticketId = (url.searchParams.get("ticketId") ?? "").trim();

  if (ticketId) {
    const [ticketSnap, msgsSnap] = await Promise.all([
      guard.db.collection("support_tickets").doc(ticketId).get(),
      guard.db
        .collection("support_ticket_messages")
        .where("ticketId", "==", ticketId)
        .get()
    ]);

    if (!ticketSnap.exists) {
      return NextResponse.json({ error: "Support ticket not found." }, { status: 404 });
    }

    const rawTicket = ticketSnap.data() as Record<string, unknown>;
    const userId = String(rawTicket.userId ?? "");
    const userNameMap = new Map<string, string>();
    if (userId) {
      const uSnap = await guard.db.collection("users").doc(userId).get();
      if (uSnap.exists) {
        userNameMap.set(
          userId,
          String(uSnap.get("fullName") ?? uSnap.get("full_name") ?? "Mobile User")
        );
      }
    }

    const mappedTicket = mapTicketDoc(ticketSnap.id, rawTicket, userNameMap);

    let messages = msgsSnap.docs
      .map((doc) => {
        const m = doc.data() as Record<string, unknown>;
        return {
          id: doc.id,
          sender_type: String(m.senderType ?? m.sender_type ?? "ADMIN"),
          sender_name: String(m.senderName ?? m.sender_name ?? "Support"),
          message: String(m.message ?? ""),
          is_internal_note: Boolean(m.isInternalNote ?? m.is_internal_note ?? false),
          created_at: toIso(m.createdAt ?? m.created_at),
          _sortMs: toEpochMs(m.createdAt ?? m.created_at, 0)
        };
      })
      .sort((a, b) => a._sortMs - b._sortMs)
      .map(({ _sortMs: _ignored, ...rest }) => rest);

    // Tickets submitted directly from the Android app store initial text in ticket.message
    const initialBody = String(rawTicket.message ?? "").trim();
    if (messages.length === 0 && initialBody) {
      messages = [
        {
          id: `${ticketSnap.id}-initial`,
          sender_type: "CUSTOMER",
          sender_name: mappedTicket.requester_name,
          message: initialBody,
          is_internal_note: false,
          created_at: mappedTicket.created_at
        }
      ];
    }

    return NextResponse.json({
      ticket: mappedTicket,
      messages
    });
  }

  const [ticketsSnap, usersSnap] = await Promise.all([
    guard.db.collection("support_tickets").get(),
    guard.db.collection("users").get()
  ]);

  const userNameMap = new Map<string, string>();
  for (const doc of usersSnap.docs) {
    const u = doc.data() as Record<string, unknown>;
    userNameMap.set(doc.id, String(u.fullName ?? u.full_name ?? "Mobile User"));
  }

  let items = ticketsSnap.docs
    .map((doc) => {
      const t = doc.data() as Record<string, unknown>;
      return {
        ...mapTicketDoc(doc.id, t, userNameMap),
        _sortMs: toEpochMs(t.updatedAt ?? t.updated_at ?? t.createdAt, 0)
      };
    })
    .sort((a, b) => b._sortMs - a._sortMs);

  if (status !== "ALL") {
    items = items.filter((t) => t.status === status);
  }

  return NextResponse.json({
    items: items.slice(0, 150).map(({ _sortMs: _ignored, ...rest }) => rest)
  });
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
    const priority = String(body.priority ?? "NORMAL").trim().toUpperCase();
    const message = String(body.message ?? "").trim();
    const businessId = body.businessId ? String(body.businessId).trim() : null;

    if (!requesterName || !requesterEmail || !subject || !message) {
      return NextResponse.json(
        { error: "requesterName, requesterEmail, subject, and message are required." },
        { status: 400 }
      );
    }

    const ticketNumber = `TKT-${Date.now().toString(36).toUpperCase()}`;
    const ticketRef = guard.db.collection("support_tickets").doc();
    const payload = {
      ticketNumber,
      userId: "admin_logged",
      businessId,
      requesterName,
      requesterEmail,
      userEmail: requesterEmail,
      subject,
      message,
      category,
      priority,
      status: "OPEN",
      assignedAdminId: guard.admin.id,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    };
    await ticketRef.set(payload);

    await guard.db.collection("support_ticket_messages").add({
      ticketId: ticketRef.id,
      senderType: "ADMIN",
      senderId: guard.admin.id,
      senderName: guard.admin.fullName,
      message,
      isInternalNote: false,
      createdAt: FieldValue.serverTimestamp()
    });

    await writeAdminAuditLog({
      db: guard.db,
      admin: guard.admin,
      action: "SUPPORT_TICKET_CREATED",
      resourceType: "SUPPORT_TICKET",
      resourceId: ticketRef.id,
      req
    });

    return NextResponse.json({
      ticket: mapTicketDoc(ticketRef.id, {
        ...payload,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
    });
  }

  const ticketId = String(body.ticketId ?? "").trim();
  const message = String(body.message ?? "").trim();
  const isInternalNote = Boolean(body.isInternalNote);
  if (!ticketId || !message) {
    return NextResponse.json({ error: "ticketId and message are required." }, { status: 400 });
  }

  const ticketRef = guard.db.collection("support_tickets").doc(ticketId);
  const ticketSnap = await ticketRef.get();
  if (!ticketSnap.exists) {
    return NextResponse.json({ error: "Support ticket not found." }, { status: 404 });
  }

  // Ensure initial Android message is preserved in thread before appending admin reply
  const existingMsgs = await guard.db
    .collection("support_ticket_messages")
    .where("ticketId", "==", ticketId)
    .limit(1)
    .get();
  const rawTicket = ticketSnap.data() as Record<string, unknown>;
  if (existingMsgs.empty && typeof rawTicket.message === "string" && rawTicket.message.trim()) {
    await guard.db.collection("support_ticket_messages").add({
      ticketId,
      senderType: "CUSTOMER",
      senderId: String(rawTicket.userId ?? ""),
      senderName: String(rawTicket.requesterName ?? rawTicket.userEmail ?? "Customer"),
      message: rawTicket.message,
      isInternalNote: false,
      createdAt: rawTicket.createdAt ?? FieldValue.serverTimestamp()
    });
  }

  await guard.db.collection("support_ticket_messages").add({
    ticketId,
    senderType: "ADMIN",
    senderId: guard.admin.id,
    senderName: guard.admin.fullName,
    message,
    isInternalNote,
    createdAt: FieldValue.serverTimestamp()
  });

  await ticketRef.update({
    ...(isInternalNote
      ? {}
      : {
          status: "WAITING_CUSTOMER",
          resolutionNotes: message.slice(0, 1000)
        }),
    updatedAt: FieldValue.serverTimestamp()
  });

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

  const ticketRef = guard.db.collection("support_tickets").doc(ticketId);
  const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
  if (status) {
    updates.status = status;
    if (status === "RESOLVED" || status === "CLOSED") {
      updates.resolvedAt = new Date().toISOString();
    }
  }
  if (priority) updates.priority = priority;

  await ticketRef.update(updates);

  await writeAdminAuditLog({
    db: guard.db,
    admin: guard.admin,
    action: "SUPPORT_TICKET_UPDATED",
    resourceType: "SUPPORT_TICKET",
    resourceId: ticketId,
    req,
    metadata: { status, priority }
  });

  return NextResponse.json({ ok: true });
}
