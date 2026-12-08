"use client";

import React, { useCallback, useEffect, useState } from "react";
import { LifeBuoy, Lock, MessageSquarePlus, Send, X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { AdminProfile, hasPermission } from "@/lib/types";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  StatusBadge,
  SuccessBanner
} from "../ui/Primitives";

interface SupportTicket {
  id: string;
  ticket_number: string;
  business_id: string | null;
  requester_name: string;
  requester_email: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  created_at: string;
  updated_at: string;
}

interface TicketMessage {
  id: string;
  sender_type: string;
  sender_name: string;
  message: string;
  is_internal_note: boolean;
  created_at: string;
}

export function SupportTicketsSection({ token, admin }: { token: string; admin: AdminProfile }) {
  const canWrite = hasPermission(admin, "tickets:write");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [items, setItems] = useState<SupportTicket[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<TicketMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [replyText, setReplyText] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [reqName, setReqName] = useState("");
  const [reqEmail, setReqEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("BILLING");
  const [priority, setPriority] = useState("MEDIUM");
  const [initialMessage, setInitialMessage] = useState("");

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ items: SupportTicket[] }>(
        `/api/admin/tickets?status=${encodeURIComponent(statusFilter)}`,
        { token }
      );
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load support tickets");
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  async function openThread(ticket: SupportTicket) {
    setSelectedTicket(ticket);
    setThreadLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ ticket: SupportTicket; messages: TicketMessage[] }>(
        `/api/admin/tickets?ticketId=${encodeURIComponent(ticket.id)}`,
        { token }
      );
      setSelectedTicket(res.ticket);
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load ticket conversation");
    } finally {
      setThreadLoading(false);
    }
  }

  async function createTicket(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ ticket: SupportTicket }>("/api/admin/tickets", {
        method: "POST",
        token,
        body: {
          mode: "CREATE",
          requesterName: reqName,
          requesterEmail: reqEmail,
          subject,
          category,
          priority,
          message: initialMessage
        }
      });
      setShowCreate(false);
      setReqName("");
      setReqEmail("");
      setSubject("");
      setInitialMessage("");
      setNotice(`Support ticket ${res.ticket.ticket_number} created.`);
      await loadTickets();
      await openThread(res.ticket);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create ticket");
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/admin/tickets", {
        method: "POST",
        token,
        body: {
          mode: "REPLY",
          ticketId: selectedTicket.id,
          message: replyText.trim(),
          isInternalNote
        }
      });
      setReplyText("");
      setNotice(isInternalNote ? "Internal note saved." : "Reply sent to customer.");
      await openThread(selectedTicket);
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to post reply");
    } finally {
      setBusy(false);
    }
  }

  async function updateTicketMeta(updates: { status?: string; priority?: string }) {
    if (!selectedTicket) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/admin/tickets", {
        method: "PATCH",
        token,
        body: { ticketId: selectedTicket.id, ...updates }
      });
      setNotice("Ticket status updated.");
      await openThread(selectedTicket);
      await loadTickets();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update ticket");
    } finally {
      setBusy(false);
    }
  }

  function statusTone(status: string): "success" | "warning" | "danger" | "info" | "neutral" {
    if (status === "RESOLVED" || status === "CLOSED") return "success";
    if (status === "OPEN") return "danger";
    if (status === "IN_PROGRESS") return "info";
    return "warning";
  }

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-1.5">
          {["ALL", "OPEN", "IN_PROGRESS", "WAITING_CUSTOMER", "RESOLVED", "CLOSED"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === st
                  ? "bg-[#123C2D] text-white"
                  : "bg-[#F4F7F5] text-[#5A6B62] hover:text-[#18231D]"
              }`}
            >
              {st.replace("_", " ")}
            </button>
          ))}
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#16A36A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#138A59]"
          >
            <MessageSquarePlus className="h-4 w-4" />
            Log Support Ticket
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          {loading ? (
            <LoadingState />
          ) : items.length === 0 ? (
            <EmptyState
              title="No Support Tickets"
              description="There are no customer tickets matching the selected status filter."
            />
          ) : (
            <div className="divide-y divide-[#E2EAE5] overflow-hidden rounded-2xl border border-[#E2EAE5] bg-white shadow-sm">
              {items.map((t) => {
                const active = selectedTicket?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => openThread(t)}
                    className={`w-full p-4 text-left transition hover:bg-[#F9FBFA] ${
                      active ? "bg-[#F4F7F5]" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#123C2D]">
                        {t.ticket_number}
                      </span>
                      <StatusBadge label={t.status} tone={statusTone(t.status)} />
                    </div>
                    <p className="mt-1.5 font-semibold text-[#18231D]">{t.subject}</p>
                    <p className="mt-1 text-xs text-[#5A6B62]">
                      {t.requester_name} ({t.requester_email}) • {t.priority}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          {!selectedTicket ? (
            <div className="flex h-full min-h-[340px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#CBD8D1] bg-white p-8 text-center">
              <LifeBuoy className="h-8 w-8 text-[#16A36A]" />
              <h3 className="mt-3 text-base font-bold text-[#18231D]">Select a Ticket</h3>
              <p className="mt-1 max-w-sm text-sm text-[#5A6B62]">
                Choose a customer ticket on the left to inspect conversation history, post replies, or update resolution status.
              </p>
            </div>
          ) : (
            <div className="flex flex-col rounded-2xl border border-[#E2EAE5] bg-white shadow-sm">
              <div className="border-b border-[#E2EAE5] p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-xs font-bold text-[#16A36A]">
                      {selectedTicket.ticket_number} • {selectedTicket.category}
                    </p>
                    <h3 className="mt-1 text-lg font-bold text-[#18231D]">
                      {selectedTicket.subject}
                    </h3>
                    <p className="text-xs text-[#5A6B62]">
                      {selectedTicket.requester_name} &lt;{selectedTicket.requester_email}&gt;
                    </p>
                  </div>
                  {canWrite && (
                    <div className="flex flex-wrap gap-2">
                      <select
                        disabled={busy}
                        value={selectedTicket.priority}
                        onChange={(e) => updateTicketMeta({ priority: e.target.value })}
                        className="rounded-lg border border-[#CBD8D1] bg-white px-2.5 py-1.5 text-xs font-semibold"
                      >
                        <option value="LOW">LOW</option>
                        <option value="NORMAL">NORMAL</option>
                        <option value="MEDIUM">MEDIUM</option>
                        <option value="HIGH">HIGH</option>
                        <option value="URGENT">URGENT</option>
                      </select>
                      <select
                        disabled={busy}
                        value={selectedTicket.status}
                        onChange={(e) => updateTicketMeta({ status: e.target.value })}
                        className="rounded-lg border border-[#CBD8D1] bg-white px-2.5 py-1.5 text-xs font-semibold"
                      >
                        <option value="OPEN">OPEN</option>
                        <option value="IN_PROGRESS">IN_PROGRESS</option>
                        <option value="WAITING_CUSTOMER">WAITING_CUSTOMER</option>
                        <option value="RESOLVED">RESOLVED</option>
                        <option value="CLOSED">CLOSED</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>

              <div className="max-h-[380px] space-y-3 overflow-y-auto bg-[#F4F7F5] p-5">
                {threadLoading ? (
                  <LoadingState label="Loading messages..." />
                ) : messages.length === 0 ? (
                  <p className="text-center text-xs text-[#5A6B62]">No messages recorded yet.</p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl border p-3.5 text-sm ${
                        m.is_internal_note
                          ? "border-amber-200 bg-amber-50"
                          : m.sender_type === "ADMIN"
                            ? "border-[#123C2D]/15 bg-white"
                            : "border-emerald-200 bg-emerald-50"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#123C2D]">
                          {m.sender_name}{" "}
                          {m.is_internal_note && (
                            <span className="ml-1 inline-flex items-center gap-1 rounded bg-amber-200 px-1.5 py-0.5 text-[10px] text-amber-900">
                              <Lock className="h-3 w-3" /> INTERNAL NOTE
                            </span>
                          )}
                        </span>
                        <span className="text-[#5A6B62]">
                          {new Date(m.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-[#18231D]">{m.message}</p>
                    </div>
                  ))
                )}
              </div>

              {canWrite && (
                <form onSubmit={sendReply} className="space-y-3 border-t border-[#E2EAE5] p-4">
                  <textarea
                    rows={3}
                    required
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={
                      isInternalNote
                        ? "Write an internal note visible only to administrators..."
                        : "Write a customer response..."
                    }
                    className="w-full rounded-xl border border-[#CBD8D1] p-3 text-sm focus:border-[#16A36A] focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#5A6B62]">
                      <input
                        type="checkbox"
                        checked={isInternalNote}
                        onChange={(e) => setIsInternalNote(e.target.checked)}
                        className="rounded border-[#CBD8D1] text-[#123C2D]"
                      />
                      Save as internal admin note (hidden from customer)
                    </label>
                    <button
                      type="submit"
                      disabled={busy || !replyText.trim()}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#123C2D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0E2F23] disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {busy ? "Sending..." : isInternalNote ? "Save Internal Note" : "Send Reply"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E2EAE5] pb-3">
              <h3 className="text-lg font-bold text-[#18231D]">Log Customer Support Ticket</h3>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="h-5 w-5 text-[#5A6B62]" />
              </button>
            </div>
            <form onSubmit={createTicket} className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#5A6B62]">Customer Name</label>
                  <input
                    required
                    value={reqName}
                    onChange={(e) => setReqName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5A6B62]">Customer Email</label>
                  <input
                    type="email"
                    required
                    value={reqEmail}
                    onChange={(e) => setReqEmail(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#5A6B62]">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#CBD8D1] bg-white px-3 py-2"
                  >
                    <option value="BILLING">BILLING</option>
                    <option value="SYNC_ISSUE">SYNC_ISSUE</option>
                    <option value="ACCOUNT">ACCOUNT</option>
                    <option value="BUG_REPORT">BUG_REPORT</option>
                    <option value="GENERAL">GENERAL</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5A6B62]">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#CBD8D1] bg-white px-3 py-2"
                  >
                    <option value="LOW">LOW</option>
                    <option value="NORMAL">NORMAL</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                    <option value="URGENT">URGENT</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">Subject</label>
                <input
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">Initial Details</label>
                <textarea
                  rows={3}
                  required
                  value={initialMessage}
                  onChange={(e) => setInitialMessage(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-xl border border-[#CBD8D1] px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-[#123C2D] px-4 py-2 text-xs font-semibold text-white"
                >
                  {busy ? "Creating..." : "Create Ticket"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
