"use client";

import React, { useState } from "react";
import { HelpCircle, Megaphone, Send, Wifi, WifiOff } from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { friendlyFirebaseError } from "@/lib/firebase";
import { formatDateTime } from "@/lib/finance";
import { submitSupportTicketRecord } from "@/lib/workspace-service";

export default function SupportPage() {
  const {
    db,
    firebaseUser,
    activeBusiness,
    announcements,
    supportTickets,
    isOnline,
    syncing,
    notify
  } = useWorkspace();

  const [subject, setSubject] = useState("");
  const [priority, setPriority] = useState<"LOW" | "NORMAL" | "HIGH" | "URGENT">("NORMAL");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser) return;
    setSubmitting(true);
    try {
      await submitSupportTicketRecord(db, {
        userId: firebaseUser.uid,
        businessId: activeBusiness?.id ?? null,
        userEmail: firebaseUser.email ?? "",
        subject,
        message,
        priority
      });
      setSubject("");
      setMessage("");
      setPriority("NORMAL");
      notify("Support ticket submitted. Our team will respond shortly.", "success");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Help, Sync Status & Support</h1>
        <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
          Cloud sync diagnostics, platform announcements, and support ticket tracking
        </p>
      </div>

      {/* Cloud Sync Diagnostics */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-xl ${
              isOnline
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                : "bg-amber-100 text-amber-700"
            }`}
          >
            {isOnline ? <Wifi className="h-5 w-5" /> : <WifiOff className="h-5 w-5" />}
          </div>
          <div>
            <p className="font-display text-sm font-bold">
              {syncing
                ? "Syncing with IBKHABUDGET Cloud..."
                : isOnline
                  ? "Real-time Cloud Sync Active"
                  : "Working in Offline Cache Mode"}
            </p>
            <p className="text-xs text-brand-muted">
              Changes made on web and Android sync automatically through the shared Firestore
              database.
            </p>
          </div>
        </div>
        <StatusPill label={isOnline ? "ONLINE" : "OFFLINE"} tone={isOnline ? "success" : "warning"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-brand-border bg-white p-6 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface"
        >
          <h2 className="flex items-center gap-2 font-display text-base font-bold">
            <HelpCircle className="h-4 w-4 text-brand-emerald" /> Submit a Support Ticket
          </h2>
          <div className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Subject *</label>
              <input
                type="text"
                required
                minLength={2}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Describe your question or issue"
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Priority</label>
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as "LOW" | "NORMAL" | "HIGH" | "URGENT")
                }
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              >
                <option value="LOW">Low</option>
                <option value="NORMAL">Normal</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Message *</label>
              <textarea
                rows={4}
                required
                minLength={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Include invoice numbers, error text, or details..."
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-emerald px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" /> {submitting ? "Sending..." : "Submit Ticket"}
            </button>
          </div>
        </form>

        <div className="space-y-5">
          <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <Megaphone className="h-4 w-4 text-brand-emerald" /> Announcements (
              {announcements.length})
            </h2>
            <div className="mt-3 space-y-2.5">
              {announcements.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-brand-border p-3 text-xs dark:border-brand-darkBorder"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold">{a.title}</p>
                    <span className="text-[11px] text-brand-muted">
                      {formatDateTime(a.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-brand-muted">{a.body}</p>
                </div>
              ))}
              {announcements.length === 0 && (
                <p className="text-xs text-brand-muted">No announcements at this time.</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
            <h2 className="font-display text-base font-bold">
              My Support Tickets ({supportTickets.length})
            </h2>
            <div className="mt-3 space-y-2.5">
              {supportTickets.map((tk) => (
                <div
                  key={tk.id}
                  className="rounded-xl border border-brand-border p-3 text-xs dark:border-brand-darkBorder"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold">{tk.subject}</p>
                    <StatusPill
                      label={tk.status}
                      tone={
                        tk.status === "RESOLVED" || tk.status === "CLOSED" ? "success" : "warning"
                      }
                    />
                  </div>
                  <p className="mt-1 text-brand-muted">{tk.message}</p>
                  {tk.resolutionNotes && (
                    <div className="mt-2 rounded-lg bg-emerald-50 p-2 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-200">
                      <strong>Admin Response:</strong> {tk.resolutionNotes}
                    </div>
                  )}
                  <p className="mt-1.5 text-[11px] text-brand-muted">
                    {tk.priority} • {formatDateTime(tk.createdAt)}
                  </p>
                </div>
              ))}
              {supportTickets.length === 0 && (
                <p className="text-xs text-brand-muted">No support tickets submitted yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
