"use client";

import React, { useMemo, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { friendlyFirebaseError } from "@/lib/firebase";
import { formatDateTime } from "@/lib/finance";
import { markNotificationReadRecord } from "@/lib/workspace-service";

export default function NotificationsPage() {
  const { db, notifications, notify } = useWorkspace();
  const [filter, setFilter] = useState<"ALL" | "TRANSACTION" | "STOCK" | "UNREAD">("ALL");
  const [markingAll, setMarkingAll] = useState(false);

  const unread = useMemo(() => notifications.filter((n) => !n.read), [notifications]);

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === "UNREAD") return !n.read;
      if (filter === "TRANSACTION") return n.type.startsWith("TRANSACTION");
      if (filter === "STOCK") return n.type.includes("STOCK");
      return true;
    });
  }, [notifications, filter]);

  async function markAllRead() {
    if (!db || unread.length === 0) return;
    setMarkingAll(true);
    try {
      await Promise.all(unread.map((n) => markNotificationReadRecord(db, n.id)));
      notify("All notifications marked as read.", "success");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Notifications</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            {unread.length} unread alert(s) • {notifications.length} total
          </p>
        </div>
        {unread.length > 0 && (
          <button
            type="button"
            disabled={markingAll}
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-deep px-4 py-2 text-xs font-bold text-white hover:bg-brand-deepHover disabled:opacity-60"
          >
            <CheckCheck className="h-4 w-4" /> Mark All Read
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["ALL", "All"],
            ["UNREAD", `Unread (${unread.length})`],
            ["TRANSACTION", "Transactions"],
            ["STOCK", "Stock Alerts"]
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
              filter === key
                ? "bg-brand-deep text-white dark:bg-brand-emerald"
                : "border border-brand-border bg-white text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-2.5">
        {filtered.map((n) => (
          <div
            key={n.id}
            onClick={async () => {
              if (!db || n.read) return;
              try {
                await markNotificationReadRecord(db, n.id);
              } catch {
                // ignore
              }
            }}
            className={`cursor-pointer rounded-2xl border p-4 transition ${
              n.read
                ? "border-brand-border bg-white dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                : "border-brand-emerald/60 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/20"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-xl bg-brand-surfaceTint p-2 text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight">
                  <Bell className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-display text-sm font-bold">{n.title}</p>
                    <StatusPill
                      label={n.type.replace(/_/g, " ")}
                      tone={n.type.includes("OUT_OF_STOCK") ? "danger" : "info"}
                    />
                    {!n.read && <StatusPill label="NEW" tone="success" />}
                  </div>
                  <p className="mt-1 text-xs text-brand-muted dark:text-brand-darkMuted">
                    {n.message}
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-[11px] text-brand-muted">
                {formatDateTime(n.createdAt)}
              </span>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="rounded-2xl border border-brand-border bg-white p-8 text-center text-sm text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface">
            No notifications match this filter.
          </div>
        )}
      </div>
    </div>
  );
}
