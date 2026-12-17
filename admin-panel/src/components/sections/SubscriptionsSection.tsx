"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search, SlidersHorizontal, X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { AdminProfile, formatNairaMinor, hasPermission } from "@/lib/types";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  StatusBadge,
  SuccessBanner
} from "../ui/Primitives";

interface PlanRecord {
  code: string;
  name: string;
  monthly_price_minor: number;
  annual_price_minor: number;
  max_products: number;
  max_businesses: number;
  max_branches: number;
  max_staff: number;
  monthly_export_limit: number;
  feature_bulk_import: boolean;
  feature_quotes: boolean;
  feature_wholesale: boolean;
  feature_starter_reports: boolean;
  feature_cash_shifts: boolean;
  feature_auto_reorder: boolean;
  feature_deep_analytics: boolean;
  feature_branch_transfers: boolean;
  feature_audit_export: boolean;
  features_summary: string;
}

const CAPABILITY_FIELDS: Array<{ key: keyof Pick<PlanRecord, "feature_bulk_import" | "feature_quotes" | "feature_wholesale" | "feature_starter_reports" | "feature_cash_shifts" | "feature_auto_reorder" | "feature_deep_analytics" | "feature_branch_transfers" | "feature_audit_export">; bodyKey: string; label: string }> = [
  { key: "feature_bulk_import", bodyKey: "featureBulkImport", label: "CSV Bulk Import" },
  { key: "feature_quotes", bodyKey: "featureQuotes", label: "Proforma Quotes" },
  { key: "feature_wholesale", bodyKey: "featureWholesale", label: "Wholesale Mode" },
  { key: "feature_starter_reports", bodyKey: "featureStarterReports", label: "Tax & Debt Aging" },
  { key: "feature_cash_shifts", bodyKey: "featureCashShifts", label: "Cash Shift Z-Report" },
  { key: "feature_auto_reorder", bodyKey: "featureAutoReorder", label: "Auto Low-Stock PO" },
  { key: "feature_deep_analytics", bodyKey: "featureDeepAnalytics", label: "Margin & Staff Intel" },
  { key: "feature_branch_transfers", bodyKey: "featureBranchTransfers", label: "Branch Transfers" },
  { key: "feature_audit_export", bodyKey: "featureAuditExport", label: "Audit Pack & Multi-Shop" }
];

interface SubRecord {
  id: string;
  user_id: string;
  plan_code: string;
  billing_cycle: string;
  status: string;
  raw_status?: string;
  renews_at: string;
  grace_ends_at?: string | null;
  days_until_renewal?: number | null;
  user: { full_name: string; email: string } | null;
}

interface SubSummary {
  total: number;
  active: number;
  grace: number;
  expired: number;
  expiringSoon: number;
}

function fmtLimit(val: number): string {
  return val < 0 || val >= 999_999 ? "Unlimited" : String(val);
}

export function SubscriptionsSection({ token, admin }: { token: string; admin: AdminProfile }) {
  const canWrite = hasPermission(admin, "subscriptions:write");
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [subs, setSubs] = useState<SubRecord[]>([]);
  const [summary, setSummary] = useState<SubSummary | null>(null);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingPlan, setEditingPlan] = useState<PlanRecord | null>(null);
  const [managingSub, setManagingSub] = useState<{
    id: string;
    label: string;
    planCode: string;
    billingCycle: string;
    status: string;
    extendDays: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        ...(search.trim() ? { search: search.trim() } : {})
      });
      const res = await apiFetch<{
        plans: PlanRecord[];
        summary?: SubSummary;
        subscriptions: SubRecord[];
      }>(`/api/admin/subscriptions?${params.toString()}`, { token });
      setPlans(res.plans);
      setSummary(res.summary ?? null);
      setSubs(res.subscriptions);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load subscriptions");
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, search]);

  useEffect(() => {
    load();
  }, [load]);

  async function savePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPlan) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/admin/subscriptions", {
        method: "PATCH",
        token,
        body: {
          kind: "UPDATE_PLAN",
          code: editingPlan.code,
          name: editingPlan.name,
          monthlyPriceMinor: editingPlan.monthly_price_minor,
          annualPriceMinor: editingPlan.annual_price_minor,
          maxProducts: editingPlan.max_products,
          maxBusinesses: editingPlan.max_businesses,
          maxBranches: editingPlan.max_branches,
          maxStaff: editingPlan.max_staff,
          monthlyExportLimit: editingPlan.monthly_export_limit,
          featureBulkImport: editingPlan.feature_bulk_import,
          featureQuotes: editingPlan.feature_quotes,
          featureWholesale: editingPlan.feature_wholesale,
          featureStarterReports: editingPlan.feature_starter_reports,
          featureCashShifts: editingPlan.feature_cash_shifts,
          featureAutoReorder: editingPlan.feature_auto_reorder,
          featureDeepAnalytics: editingPlan.feature_deep_analytics,
          featureBranchTransfers: editingPlan.feature_branch_transfers,
          featureAuditExport: editingPlan.feature_audit_export,
          featuresSummary: editingPlan.features_summary
        }
      });
      setNotice(`Updated ${editingPlan.name} plan pricing and quotas.`);
      setEditingPlan(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update plan");
    } finally {
      setBusy(false);
    }
  }

  async function syncCleanDefaults() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/admin/subscriptions", {
        method: "PATCH",
        token,
        body: { kind: "RESET_DEFAULT_PLANS" }
      });
      setNotice("Synced clean plan descriptions, quotas, and pricing defaults across Firestore.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sync plan defaults");
    } finally {
      setBusy(false);
    }
  }

  async function updateCustomerSub(subId: string, payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/admin/subscriptions", {
        method: "PATCH",
        token,
        body: { kind: "UPDATE_SUBSCRIPTION", subscriptionId: subId, ...payload }
      });
      setNotice("Subscription updated successfully.");
      setManagingSub(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update subscription");
    } finally {
      setBusy(false);
    }
  }

  if (loading && plans.length === 0) return <LoadingState />;

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: "Total Records", value: summary.total, tone: "text-[#18231D]" },
            { label: "Active", value: summary.active, tone: "text-[#16A36A]" },
            { label: "Expiring ≤ 7d", value: summary.expiringSoon, tone: "text-amber-600" },
            { label: "Grace Period", value: summary.grace, tone: "text-amber-700" },
            { label: "Expired", value: summary.expired, tone: "text-red-600" }
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-[#E2EAE5] bg-white px-4 py-3 shadow-sm"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6B62]">
                {stat.label}
              </p>
              <p className={`mt-1 text-2xl font-extrabold tabular-nums ${stat.tone}`}>
                {stat.value}
              </p>
            </div>
          ))}
        </div>
      )}

      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-[#18231D]">Subscription Tiers &amp; Quotas</h3>
          {canWrite && (
            <button
              type="button"
              disabled={busy}
              onClick={syncCleanDefaults}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD8D1] bg-white px-3 py-1.5 text-xs font-semibold text-[#123C2D] hover:bg-[#F4F7F5] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
              Sync Clean Defaults
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {plans.map((p) => (
            <div
              key={p.code}
              className="flex flex-col justify-between rounded-2xl border border-[#E2EAE5] bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#123C2D]">{p.name}</span>
                  <StatusBadge label={p.code} tone="info" />
                </div>
                <p className="mt-3 text-xl font-extrabold text-[#18231D]">
                  {p.monthly_price_minor === 0 ? "Free" : `${formatNairaMinor(p.monthly_price_minor)}/mo`}
                </p>
                <p className="text-xs text-[#5A6B62]">
                  Annual: {p.annual_price_minor === 0 ? "Free" : formatNairaMinor(p.annual_price_minor)}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl bg-[#F4F7F5] p-2.5 text-[11px] text-[#18231D]">
                  <span>
                    Products: <strong>{fmtLimit(p.max_products)}</strong>
                  </span>
                  <span>
                    Businesses: <strong>{fmtLimit(p.max_businesses)}</strong>
                  </span>
                  <span>
                    Branches: <strong>{fmtLimit(p.max_branches)}</strong>
                  </span>
                  <span>
                    Staff: <strong>{fmtLimit(p.max_staff)}</strong>
                  </span>
                  <span className="col-span-2">
                    Monthly Exports: <strong>{fmtLimit(p.monthly_export_limit)}</strong>
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {CAPABILITY_FIELDS.filter((c) => p[c.key]).map((c) => (
                    <span
                      key={c.key}
                      className="rounded-md bg-[#E7F5EE] px-2 py-0.5 text-[10px] font-semibold text-[#123C2D]"
                    >
                      {c.label}
                    </span>
                  ))}
                  {CAPABILITY_FIELDS.every((c) => !p[c.key]) && (
                    <span className="rounded-md bg-[#F4F7F5] px-2 py-0.5 text-[10px] font-medium text-[#5A6B62]">
                      Core Ledger Only
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs text-[#5A6B62]">{p.features_summary}</p>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setEditingPlan({ ...p })}
                  className="mt-4 w-full rounded-xl border border-[#CBD8D1] py-2 text-xs font-semibold text-[#123C2D] hover:bg-[#F4F7F5]"
                >
                  Edit Plan Pricing &amp; Quotas
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {editingPlan && (
        <form onSubmit={savePlan} className="space-y-4 rounded-2xl border border-[#16A36A] bg-white p-6 shadow-md">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-[#123C2D]">
              Edit {editingPlan.name} ({editingPlan.code})
            </h4>
            <button type="button" onClick={() => setEditingPlan(null)} aria-label="Close">
              <X className="h-4 w-4 text-[#5A6B62]" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-[#5A6B62]">Plan Display Name</label>
              <input
                type="text"
                value={editingPlan.name}
                onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5A6B62]">
                Monthly Price (Kobo / Minor)
              </label>
              <input
                type="number"
                value={editingPlan.monthly_price_minor}
                onChange={(e) =>
                  setEditingPlan({ ...editingPlan, monthly_price_minor: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5A6B62]">
                Annual Price (Kobo / Minor)
              </label>
              <input
                type="number"
                value={editingPlan.annual_price_minor}
                onChange={(e) =>
                  setEditingPlan({ ...editingPlan, annual_price_minor: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5A6B62]">
                Max Products (-1 = Unlimited)
              </label>
              <input
                type="number"
                value={editingPlan.max_products}
                onChange={(e) =>
                  setEditingPlan({ ...editingPlan, max_products: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5A6B62]">Max Businesses</label>
              <input
                type="number"
                value={editingPlan.max_businesses}
                onChange={(e) =>
                  setEditingPlan({ ...editingPlan, max_businesses: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5A6B62]">
                Max Branches (-1 = Unlimited)
              </label>
              <input
                type="number"
                value={editingPlan.max_branches}
                onChange={(e) =>
                  setEditingPlan({ ...editingPlan, max_branches: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5A6B62]">
                Max Staff (-1 = Unlimited)
              </label>
              <input
                type="number"
                value={editingPlan.max_staff}
                onChange={(e) =>
                  setEditingPlan({ ...editingPlan, max_staff: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5A6B62]">
                Monthly Exports (-1 = Unlimited)
              </label>
              <input
                type="number"
                value={editingPlan.monthly_export_limit}
                onChange={(e) =>
                  setEditingPlan({
                    ...editingPlan,
                    monthly_export_limit: Number(e.target.value)
                  })
                }
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#5A6B62]">Features Summary</label>
            <input
              type="text"
              value={editingPlan.features_summary}
              onChange={(e) =>
                setEditingPlan({ ...editingPlan, features_summary: e.target.value })
              }
              className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-[#5A6B62]">Tier Feature Capabilities</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {CAPABILITY_FIELDS.map((cap) => (
                <label
                  key={cap.key}
                  className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#E2EAE5] bg-[#F4F7F5] px-3 py-2 text-xs font-medium text-[#18231D]"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(editingPlan[cap.key])}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, [cap.key]: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#16A36A]"
                  />
                  <span>{cap.label}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#123C2D] px-4 py-2 text-sm font-semibold text-white"
            >
              Save Plan
            </button>
            <button
              type="button"
              onClick={() => setEditingPlan(null)}
              className="rounded-xl border border-[#CBD8D1] px-4 py-2 text-sm"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-[#18231D]">Customer Subscriptions</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#5A6B62]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer email or plan..."
                className="rounded-xl border border-[#CBD8D1] bg-white py-1.5 pl-8 pr-3 text-sm"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-[#CBD8D1] bg-white px-3 py-1.5 text-sm"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="EXPIRING_7D">Expiring in 7 Days</option>
              <option value="GRACE">Grace Period</option>
              <option value="EXPIRED">Expired</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>

        {subs.length === 0 ? (
          <EmptyState
            title="No Subscriptions"
            description="No customer subscriptions match this filter."
          />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#E2EAE5] bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2EAE5] bg-[#F4F7F5] text-xs uppercase text-[#5A6B62]">
                  <tr>
                    <th className="px-4 py-3">Account</th>
                    <th className="px-4 py-3">Plan / Cycle</th>
                    <th className="px-4 py-3">Effective Status</th>
                    <th className="px-4 py-3">Renews At</th>
                    {canWrite && <th className="px-4 py-3 text-right">Controls</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F4F1]">
                  {subs.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#18231D]">{s.user?.full_name ?? "User"}</p>
                        <p className="text-xs text-[#5A6B62]">{s.user?.email ?? s.user_id}</p>
                      </td>
                      <td className="px-4 py-3 font-medium">
                        {s.plan_code} ({s.billing_cycle})
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          label={s.status}
                          tone={
                            s.status === "ACTIVE"
                              ? "success"
                              : s.status === "GRACE"
                                ? "warning"
                                : "danger"
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-xs text-[#5A6B62]">
                        <p>{new Date(s.renews_at).toLocaleDateString()}</p>
                        {s.days_until_renewal !== null && s.days_until_renewal !== undefined && (
                          <p className="text-[11px]">
                            {s.days_until_renewal >= 0
                              ? `${s.days_until_renewal}d left`
                              : `${Math.abs(s.days_until_renewal)}d overdue`}
                          </p>
                        )}
                      </td>
                      {canWrite && (
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => updateCustomerSub(s.id, { status: "ACTIVE", extendDays: 30 })}
                            className="rounded-lg bg-[#16A36A] px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            +30d Renew
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setManagingSub({
                                id: s.id,
                                label: s.user?.email || s.user?.full_name || s.user_id,
                                planCode: s.plan_code,
                                billingCycle: s.billing_cycle,
                                status: s.status,
                                extendDays: 0
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[#CBD8D1] px-2.5 py-1 text-xs font-semibold text-[#123C2D] hover:bg-[#F4F7F5]"
                          >
                            <SlidersHorizontal className="h-3 w-3" />
                            Manage
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {managingSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-bold text-[#123C2D]">Manage Subscription</h4>
                <p className="text-xs text-[#5A6B62]">{managingSub.label}</p>
              </div>
              <button type="button" onClick={() => setManagingSub(null)} aria-label="Close">
                <X className="h-4 w-4 text-[#5A6B62]" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">Plan Tier</label>
                <select
                  value={managingSub.planCode}
                  onChange={(e) =>
                    setManagingSub({ ...managingSub, planCode: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] bg-white px-3 py-2"
                >
                  <option value="FREE">FREE</option>
                  <option value="STARTER">STARTER</option>
                  <option value="PROFESSIONAL">PROFESSIONAL</option>
                  <option value="BUSINESS_PLUS">BUSINESS_PLUS</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">Billing Cycle</label>
                <select
                  value={managingSub.billingCycle}
                  onChange={(e) =>
                    setManagingSub({ ...managingSub, billingCycle: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] bg-white px-3 py-2"
                >
                  <option value="MONTHLY">MONTHLY</option>
                  <option value="ANNUAL">ANNUAL</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">Status</label>
                <select
                  value={managingSub.status}
                  onChange={(e) =>
                    setManagingSub({ ...managingSub, status: e.target.value })
                  }
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] bg-white px-3 py-2"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="GRACE">GRACE</option>
                  <option value="EXPIRED">EXPIRED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A6B62]">
                  Extend Renewal By (Days, 0 = Keep Date)
                </label>
                <input
                  type="number"
                  min={0}
                  value={managingSub.extendDays}
                  onChange={(e) =>
                    setManagingSub({
                      ...managingSub,
                      extendDays: Math.max(0, Number(e.target.value) || 0)
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setManagingSub(null)}
                className="rounded-xl border border-[#CBD8D1] px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  updateCustomerSub(managingSub.id, {
                    planCode: managingSub.planCode,
                    billingCycle: managingSub.billingCycle,
                    status: managingSub.status,
                    extendDays: managingSub.extendDays
                  })
                }
                className="rounded-xl bg-[#123C2D] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                Apply Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
