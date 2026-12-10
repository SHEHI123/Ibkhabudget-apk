"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Search, ShieldOff, UserCheck, X } from "lucide-react";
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

interface UserRecord {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  email_verified: boolean;
  is_suspended: boolean;
  last_login_at: string | null;
  last_seen_at: string | null;
  is_active_24h: boolean;
  created_at: string;
  businesses: Array<{ id: string; name: string; category: string; country: string; currency_code: string }>;
  subscription: { plan_code: string; status: string; renews_at: string } | null;
}

export function UsersSection({ token, admin }: { token: string; admin: AdminProfile }) {
  const canWrite = hasPermission(admin, "users:write");
  const [items, setItems] = useState<UserRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<UserRecord | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    user: UserRecord;
    action: "SUSPEND" | "ACTIVATE" | "VERIFY_EMAIL" | "REVOKE_SESSIONS";
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        search,
        status,
        page: String(page),
        pageSize: "15"
      });
      const res = await apiFetch<{ items: UserRecord[]; total: number }>(
        `/api/admin/users?${params.toString()}`,
        { token }
      );
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, [token, search, status, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function executeAction(reason: string) {
    if (!confirmAction) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/admin/users", {
        method: "PATCH",
        token,
        body: {
          userId: confirmAction.user.id,
          action: confirmAction.action,
          reason
        }
      });
      setNotice(`Updated account status for ${confirmAction.user.email}.`);
      setConfirmAction(null);
      setSelected(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      <div className="flex flex-col gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#5A6B62]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search user name, email, or phone..."
            className="w-full rounded-xl border border-[#CBD8D1] py-2 pl-9 pr-3 text-sm focus:border-[#16A36A] focus:outline-none"
          />
        </div>
        <select
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value);
          }}
          className="rounded-xl border border-[#CBD8D1] bg-white px-3 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active Accounts</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="VERIFIED">Email Verified</option>
          <option value="UNVERIFIED">Unverified Email</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          title="No Matching Users"
          description="No SME user accounts match your current search or filter."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E2EAE5] bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2EAE5] bg-[#F4F7F5] text-xs uppercase text-[#5A6B62]">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Businesses</th>
                  <th className="px-4 py-3">Subscription</th>
                  <th className="px-4 py-3">Account Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F4F1]">
                {items.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F9FBFA]">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSelected(u)}
                        className="text-left font-semibold text-[#123C2D] hover:underline"
                      >
                        {u.full_name}
                      </button>
                      <p className="text-xs text-[#5A6B62]">
                        {u.email} • {u.phone || "No phone"}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#18231D]">
                      {u.businesses.length === 0
                        ? "None registered"
                        : u.businesses.map((b) => b.name).join(", ")}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={u.subscription ? `${u.subscription.plan_code} (${u.subscription.status})` : "FREE"}
                        tone={u.subscription?.status === "ACTIVE" ? "success" : "neutral"}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <StatusBadge
                          label={u.is_suspended ? "SUSPENDED" : "ACTIVE"}
                          tone={u.is_suspended ? "danger" : "success"}
                        />
                        <StatusBadge
                          label={u.email_verified ? "VERIFIED" : "UNVERIFIED"}
                          tone={u.email_verified ? "info" : "warning"}
                        />
                        {u.is_active_24h && <StatusBadge label="LOGGED IN 24H" tone="success" />}
                      </div>
                      {u.last_seen_at && (
                        <p className="mt-1 text-[11px] text-[#5A6B62]">
                          Last seen {new Date(u.last_seen_at).toLocaleString()}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          onClick={() => setSelected(u)}
                          className="rounded-lg border border-[#CBD8D1] px-2.5 py-1 text-xs font-semibold hover:bg-[#F4F7F5]"
                        >
                          Details
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                user: u,
                                action: u.is_suspended ? "ACTIVATE" : "SUSPEND"
                              })
                            }
                            className={`rounded-lg px-2.5 py-1 text-xs font-semibold text-white ${
                              u.is_suspended ? "bg-[#16A36A]" : "bg-red-600"
                            }`}
                          >
                            {u.is_suspended ? "Reactivate" : "Suspend"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-[#E2EAE5] px-4 py-3 text-xs text-[#5A6B62]">
            <span>
              Showing {(page - 1) * 15 + 1}–{Math.min(page * 15, total)} of {total} users
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-[#CBD8D1] px-3 py-1 font-semibold disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page * 15 >= total}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-[#CBD8D1] px-3 py-1 font-semibold disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40">
          <div className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E2EAE5] pb-4">
              <div>
                <h3 className="text-lg font-bold text-[#18231D]">{selected.full_name}</h3>
                <p className="text-xs text-[#5A6B62]">{selected.email}</p>
              </div>
              <button type="button" onClick={() => setSelected(null)}>
                <X className="h-5 w-5 text-[#5A6B62]" />
              </button>
            </div>

            <div className="mt-5 space-y-4 text-sm">
              <div className="rounded-xl bg-[#F4F7F5] p-4 space-y-1.5">
                <p><span className="font-semibold">Phone:</span> {selected.phone || "Not set"}</p>
                <p><span className="font-semibold">Joined:</span> {new Date(selected.created_at).toLocaleString()}</p>
                <p>
                  <span className="font-semibold">Last Login:</span>{" "}
                  {selected.last_login_at ? new Date(selected.last_login_at).toLocaleString() : "Not recorded"}
                </p>
                <p>
                  <span className="font-semibold">Last Active:</span>{" "}
                  {selected.last_seen_at ? new Date(selected.last_seen_at).toLocaleString() : "Not recorded"}
                </p>
                <p><span className="font-semibold">Plan:</span> {selected.subscription?.plan_code ?? "FREE"}</p>
              </div>

              <div>
                <h4 className="font-semibold text-[#18231D]">Registered Businesses ({selected.businesses.length})</h4>
                <div className="mt-2 space-y-2">
                  {selected.businesses.map((b) => (
                    <div key={b.id} className="rounded-xl border border-[#E2EAE5] p-3 text-xs">
                      <p className="font-bold text-[#123C2D]">{b.name}</p>
                      <p className="text-[#5A6B62]">
                        {b.category} • {b.country} ({b.currency_code})
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {canWrite && (
                <div className="space-y-2 pt-4 border-t border-[#E2EAE5]">
                  {!selected.email_verified && (
                    <button
                      type="button"
                      onClick={() => setConfirmAction({ user: selected, action: "VERIFY_EMAIL" })}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#16A36A] px-4 py-2.5 text-sm font-semibold text-white"
                    >
                      <UserCheck className="h-4 w-4" />
                      Mark Email Verified
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setConfirmAction({ user: selected, action: "REVOKE_SESSIONS" })}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#CBD8D1] px-4 py-2.5 text-sm font-semibold text-[#18231D]"
                  >
                    <ShieldOff className="h-4 w-4" />
                    Revoke Active App Sessions
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={`Confirm ${confirmAction?.action?.replace("_", " ")}`}
        description={`Apply ${confirmAction?.action} to ${confirmAction?.user.email}? This action is recorded in the immutable admin audit trail.`}
        danger={confirmAction?.action === "SUSPEND"}
        requireReason
        busy={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={executeAction}
      />
    </div>
  );
}
