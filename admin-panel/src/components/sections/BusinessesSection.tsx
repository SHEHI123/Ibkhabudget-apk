"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Lock, Search, ShieldAlert, X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { AdminProfile, hasPermission } from "@/lib/types";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  StatusBadge,
  SuccessBanner
} from "../ui/Primitives";

interface BusinessRecord {
  id: string;
  owner_user_id: string;
  name: string;
  category: string;
  owner_name: string;
  phone: string;
  email: string;
  country: string;
  currency_code: string;
  tax_enabled: boolean;
  tax_rate_percent: number;
  created_at: string;
  branch_count: number;
  staff_count: number;
  subscription: { plan_code: string; billing_cycle: string; status: string; renews_at: string } | null;
  active_support_grants: Array<{
    id: string;
    scope: string;
    justification: string;
    approved_by_owner: boolean;
    approved_by_super_admin_id: string | null;
    expires_at: string;
  }>;
}

interface ControlledSummary {
  active_products_count: number;
  recorded_sales_count: number;
  branches_count: number;
  pending_sync_count: number;
  failed_sync_count: number;
  privacy_notice: string;
  expires_at: string;
}

export function BusinessesSection({ token, admin }: { token: string; admin: AdminProfile }) {
  const canRequestSupport = hasPermission(admin, "support_access:request");
  const canInspectSupport = hasPermission(admin, "support_access:inspect");
  const [items, setItems] = useState<BusinessRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<BusinessRecord | null>(null);
  const [justification, setJustification] = useState("");
  const [summary, setSummary] = useState<ControlledSummary | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        search,
        category,
        page: String(page),
        pageSize: "15"
      });
      const res = await apiFetch<{ items: BusinessRecord[]; total: number }>(
        `/api/admin/businesses?${params.toString()}`,
        { token }
      );
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load businesses");
    } finally {
      setLoading(false);
    }
  }, [token, search, category, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function requestGrant(bizId: string) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/admin/businesses/support-access", {
        method: "POST",
        token,
        body: {
          action: "REQUEST_GRANT",
          businessId: bizId,
          justification,
          durationMinutes: 60
        }
      });
      setJustification("");
      setNotice("Controlled support access grant recorded.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create grant");
    } finally {
      setBusy(false);
    }
  }

  async function inspectWithGrant(bizId: string, grantId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ summary: ControlledSummary }>(
        "/api/admin/businesses/support-access",
        {
          method: "POST",
          token,
          body: { action: "INSPECT", businessId: bizId, grantId }
        }
      );
      setSummary(res.summary);
      setNotice("Audited support diagnostic inspection logged.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Inspection blocked by privacy policy");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-2xl border border-[#123C2D]/20 bg-[#123C2D]/5 p-4 text-sm text-[#123C2D]">
        <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#16A36A]" />
        <div>
          <p className="font-bold">Zero-Trust Customer Financial Privacy Enforced</p>
          <p className="text-xs text-[#5A6B62]">
            Private sales, customer debts, stock movements, and individual business ledgers are isolated by Firebase Firestore Security Rules and excluded from admin queries. Support inspection requires a time-bounded, justified, and audited grant.
          </p>
        </div>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      <div className="flex flex-col gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4 shadow-sm sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#5A6B62]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search business name, owner, or email..."
            className="w-full rounded-xl border border-[#CBD8D1] py-2 pl-9 pr-3 text-sm focus:border-[#16A36A] focus:outline-none"
          />
        </div>
        <select
          value={category}
          onChange={(e) => {
            setPage(1);
            setCategory(e.target.value);
          }}
          className="rounded-xl border border-[#CBD8D1] bg-white px-3 py-2 text-sm focus:border-[#16A36A] focus:outline-none"
        >
          <option value="ALL">All Categories</option>
          <option value="Provision Store">Provision Store</option>
          <option value="Supermarket">Supermarket</option>
          <option value="Pharmacy">Pharmacy</option>
          <option value="Boutique">Boutique</option>
          <option value="Electronics">Electronics</option>
          <option value="Restaurant">Restaurant</option>
          <option value="Wholesale">Wholesale</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          title="No Businesses Found"
          description="No registered businesses match your search criteria."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E2EAE5] bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2EAE5] bg-[#F4F7F5] text-xs uppercase text-[#5A6B62]">
                <tr>
                  <th className="px-4 py-3">Business & Owner</th>
                  <th className="px-4 py-3">Category / Currency</th>
                  <th className="px-4 py-3">Branches / Staff</th>
                  <th className="px-4 py-3">Plan & Status</th>
                  <th className="px-4 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F4F1]">
                {items.map((b) => (
                  <tr key={b.id} className="hover:bg-[#F9FBFA]">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#123C2D]">{b.name}</p>
                      <p className="text-xs text-[#5A6B62]">
                        {b.owner_name} • {b.phone || b.email}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium">{b.category}</p>
                      <p className="text-[#5A6B62]">{b.country} • {b.currency_code}</p>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {b.branch_count} branches • {b.staff_count} staff
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        label={b.subscription ? `${b.subscription.plan_code} (${b.subscription.status})` : "FREE"}
                        tone={b.subscription?.status === "ACTIVE" ? "success" : "neutral"}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelected(b);
                          setSummary(null);
                        }}
                        className="rounded-lg border border-[#CBD8D1] px-3 py-1 text-xs font-semibold hover:bg-[#F4F7F5]"
                      >
                        Inspect Metadata
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-[#E2EAE5] px-4 py-3 text-xs text-[#5A6B62]">
            <span>Showing {items.length} of {total} businesses</span>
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
          <div className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E2EAE5] pb-4">
              <div>
                <h3 className="text-lg font-bold text-[#18231D]">{selected.name}</h3>
                <p className="text-xs text-[#5A6B62]">Owner: {selected.owner_name}</p>
              </div>
              <button type="button" onClick={() => setSelected(null)}>
                <X className="h-5 w-5 text-[#5A6B62]" />
              </button>
            </div>

            <div className="mt-5 space-y-5 text-sm">
              <div className="rounded-xl bg-[#F4F7F5] p-4 space-y-1.5 text-xs">
                <p><span className="font-semibold">Category:</span> {selected.category}</p>
                <p><span className="font-semibold">Currency:</span> {selected.currency_code} ({selected.country})</p>
                <p><span className="font-semibold">Tax Config:</span> {selected.tax_enabled ? `${selected.tax_rate_percent}% enabled` : "Disabled"}</p>
                <p><span className="font-semibold">Registered:</span> {new Date(selected.created_at).toLocaleString()}</p>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                <div className="flex items-center gap-2 font-bold text-amber-900">
                  <ShieldAlert className="h-4 w-4" />
                  Controlled Support Access (Audited)
                </div>
                <p className="text-xs text-amber-800">
                  Private ledgers are locked. Only aggregate non-PII diagnostics (sync queue health & entity counts) can be viewed with an active, approved grant.
                </p>

                {selected.active_support_grants.length > 0 && (
                  <div className="space-y-2">
                    {selected.active_support_grants.map((g) => {
                      const approved = g.approved_by_owner || Boolean(g.approved_by_super_admin_id);
                      return (
                        <div key={g.id} className="rounded-lg bg-white p-3 text-xs border border-amber-200">
                          <p className="font-semibold">{g.justification}</p>
                          <p className="text-[#5A6B62]">
                            Expires: {new Date(g.expires_at).toLocaleString()} •{" "}
                            {approved ? "Approved" : "Pending Owner/Super Admin Approval"}
                          </p>
                          {canInspectSupport && approved && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => inspectWithGrant(selected.id, g.id)}
                              className="mt-2 rounded-lg bg-[#123C2D] px-3 py-1.5 font-semibold text-white"
                            >
                              Run Audited Diagnostic Summary
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {canRequestSupport && (
                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      value={justification}
                      onChange={(e) => setJustification(e.target.value)}
                      placeholder="Operational justification (e.g., Ticket #TKT-104 sync troubleshooting)..."
                      className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy || justification.trim().length < 10}
                      onClick={() => requestGrant(selected.id)}
                      className="rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {admin.roleCode === "SUPER_ADMIN"
                        ? "Create & Approve 60m Support Grant"
                        : "Request 60m Support Grant"}
                    </button>
                  </div>
                )}

                {summary && (
                  <div className="rounded-lg border border-emerald-200 bg-white p-3 text-xs space-y-1">
                    <p className="font-bold text-[#123C2D]">Audited Diagnostic Result</p>
                    <p>Active Products Count: {summary.active_products_count}</p>
                    <p>Recorded Sales Count: {summary.recorded_sales_count}</p>
                    <p>Branches: {summary.branches_count}</p>
                    <p>Sync Queue: {summary.pending_sync_count} pending / {summary.failed_sync_count} failed</p>
                    <p className="text-[#5A6B62] italic">{summary.privacy_notice}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
