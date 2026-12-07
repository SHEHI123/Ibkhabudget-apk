"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BellRing, Megaphone, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { AdminProfile, hasPermission } from "@/lib/types";
import {
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  LoadingState,
  StatusBadge,
  SuccessBanner
} from "../ui/Primitives";

interface Announcement {
  id: string;
  title: string;
  message: string;
  target_audience: string;
  channel: string;
  severity: string;
  is_active: boolean;
  sent_count: number;
  created_at: string;
}

export function AnnouncementsSection({ token, admin }: { token: string; admin: AdminProfile }) {
  const canWrite = hasPermission(admin, "announcements:write");
  const [items, setItems] = useState<Announcement[]>([]);
  const [fcmConfigured, setFcmConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [targetAudience, setTargetAudience] = useState("ALL_USERS");
  const [channel, setChannel] = useState("IN_APP");
  const [severity, setSeverity] = useState("INFO");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ items: Announcement[]; fcmConfigured: boolean }>(
        "/api/admin/announcements",
        { token }
      );
      setItems(res.items);
      setFcmConfigured(res.fcmConfigured);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load announcements");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ fcmDispatched: boolean }>("/api/admin/announcements", {
        method: "POST",
        token,
        body: { title, message, targetAudience, channel, severity }
      });
      setTitle("");
      setMessage("");
      setNotice(
        res.fcmDispatched
          ? "Announcement published and pushed via Firebase Cloud Messaging."
          : "Announcement published to the IBKHABUDGET app feed."
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to publish announcement");
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(item: Announcement) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/admin/announcements", {
        method: "PATCH",
        token,
        body: { id: item.id, isActive: !item.is_active }
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/announcements?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
        token
      });
      setDeleteTarget(null);
      setNotice("Announcement deleted.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete announcement");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {canWrite && (
          <form
            onSubmit={publish}
            className="space-y-4 rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm lg:col-span-5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Megaphone className="h-5 w-5 text-[#16A36A]" />
                <h3 className="text-base font-bold text-[#18231D]">Publish Broadcast</h3>
              </div>
              <StatusBadge
                label={fcmConfigured ? "FCM Push Ready" : "In-App Only"}
                tone={fcmConfigured ? "success" : "neutral"}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-[#5A6B62]">Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Scheduled Maintenance / New Feature"
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase text-[#5A6B62]">Message</label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write announcement content for business owners..."
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3.5 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">Audience</label>
                <select
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] bg-white px-2.5 py-2 text-xs font-semibold"
                >
                  <option value="ALL_USERS">All Users</option>
                  <option value="FREE_PLAN">Free Plan</option>
                  <option value="PAID_PLANS">Paid Plans</option>
                  <option value="EXPIRING_SOON">Expiring Soon</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">Channel</label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] bg-white px-2.5 py-2 text-xs font-semibold"
                >
                  <option value="IN_APP">In-App Banner</option>
                  <option value="PUSH_FCM">FCM Push</option>
                  <option value="ALL">In-App + FCM</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">Severity</label>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] bg-white px-2.5 py-2 text-xs font-semibold"
                >
                  <option value="INFO">INFO</option>
                  <option value="PROMO">PROMO</option>
                  <option value="WARNING">WARNING</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#123C2D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0E2F23] disabled:opacity-50"
            >
              {busy ? "Publishing..." : "Publish Notification"}
            </button>
          </form>
        )}

        <div className={canWrite ? "lg:col-span-7" : "lg:col-span-12"}>
          {loading ? (
            <LoadingState />
          ) : items.length === 0 ? (
            <EmptyState
              title="No Announcements Published"
              description="Broadcast system alerts, plan promotions, or policy updates to IBKHABUDGET mobile users."
            />
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#E2EAE5] bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BellRing className="h-4 w-4 text-[#16A36A]" />
                      <h4 className="font-bold text-[#18231D]">{item.title}</h4>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        label={item.is_active ? "ACTIVE" : "PAUSED"}
                        tone={item.is_active ? "success" : "neutral"}
                      />
                      <StatusBadge
                        label={item.severity}
                        tone={
                          item.severity === "CRITICAL"
                            ? "danger"
                            : item.severity === "WARNING"
                              ? "warning"
                              : "info"
                        }
                      />
                    </div>
                  </div>
                  <p className="mt-2 text-sm text-[#5A6B62]">{item.message}</p>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0F4F1] pt-3 text-xs text-[#5A6B62]">
                    <span>
                      Audience: {item.target_audience} • Channel: {item.channel} •{" "}
                      {new Date(item.created_at).toLocaleString()}
                    </span>
                    {canWrite && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => toggleActive(item)}
                          className="rounded-lg border border-[#CBD8D1] px-2.5 py-1 font-semibold text-[#18231D] hover:bg-[#F4F7F5]"
                        >
                          {item.is_active ? "Pause" : "Resume"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDeleteTarget(item)}
                          className="rounded-lg border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Announcement"
        description={`Remove "${deleteTarget?.title ?? ""}" from the live notification feed?`}
        confirmLabel="Delete"
        danger
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
