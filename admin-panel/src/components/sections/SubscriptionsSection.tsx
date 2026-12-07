"use client";

import React, { useCallback, useEffect, useState } from "react";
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
  features_summary: string;
}

interface SubRecord {
  id: string;
  user_id: string;
  plan_code: string;
  billing_cycle: string;
  status: string;
  renews_at: string;
  user: { full_name: string; email: string } | null;
}

export function SubscriptionsSection({ token, admin }: { token: string; admin: AdminProfile }) {
  const canWrite = hasPermission(admin, "subscriptions:write");
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [subs, setSubs] = useState<SubRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingPlan, setEditingPlan] = useState<PlanRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ plans: PlanRecord[]; subscriptions: SubRecord[] }>(
        `/api/admin/subscriptions?status=${statusFilter}`,
        { token }
      );
      setPlans(res.plans);
      setSubs(res.subscriptions);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load subscriptions");
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter]);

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
          monthlyPriceMinor: editingPlan.monthly_price_minor,
          annualPriceMinor: editingPlan.annual_price_minor,
          maxProducts: editingPlan.max_products,
          maxBusinesses: editingPlan.max_businesses,
          featuresSummary: editingPlan.features_summary
        }
      });
      setNotice(`Updated ${editingPlan.name} plan pricing and limits.`);
      setEditingPlan(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update plan");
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
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update subscription");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}

      <div>
        <h3 className="text-base font-bold text-[#18231D]">Subscription Tiers & Pricing Limits</h3>
        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {plans.map((p) => (
            <div key={p.code} className="flex flex-col justify-between rounded-2xl border border-[#E2EAE5] bg-white p-5 shadow-sm">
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
                <p className="mt-3 text-xs text-[#18231D]">
                  Products: <strong>{p.max_products < 0 ? "Unlimited" : p.max_products}</strong> • Businesses:{" "}
                  <strong>{p.max_businesses}</strong>
                </p>
                <p className="mt-2 text-xs text-[#5A6B62]">{p.features_summary}</p>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setEditingPlan({ ...p })}
                  className="mt-4 w-full rounded-xl border border-[#CBD8D1] py-2 text-xs font-semibold text-[#123C2D] hover:bg-[#F4F7F5]"
                >
                  Edit Plan Pricing & Limits
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {editingPlan && (
        <form onSubmit={savePlan} className="rounded-2xl border border-[#16A36A] bg-white p-6 shadow-md space-y-4">
          <h4 className="font-bold text-[#123C2D]">Edit {editingPlan.name} ({editingPlan.code})</h4>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-[#5A6B62]">Monthly Price (Kobo / Minor)</label>
              <input
                type="number"
                value={editingPlan.monthly_price_minor}
                onChange={(e) => setEditingPlan({ ...editingPlan, monthly_price_minor: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5A6B62]">Annual Price (Kobo / Minor)</label>
              <input
                type="number"
                value={editingPlan.annual_price_minor}
                onChange={(e) => setEditingPlan({ ...editingPlan, annual_price_minor: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5A6B62]">Max Products (-1 = Unlimited)</label>
              <input
                type="number"
                value={editingPlan.max_products}
                onChange={(e) => setEditingPlan({ ...editingPlan, max_products: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#5A6B62]">Max Businesses</label>
              <input
                type="number"
                value={editingPlan.max_businesses}
                onChange={(e) => setEditingPlan({ ...editingPlan, max_businesses: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#5A6B62]">Features Summary</label>
            <input
              type="text"
              value={editingPlan.features_summary}
              onChange={(e) => setEditingPlan({ ...editingPlan, features_summary: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[#CBD8D1] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="rounded-xl bg-[#123C2D] px-4 py-2 text-sm font-semibold text-white">
              Save Plan
            </button>
            <button type="button" onClick={() => setEditingPlan(null)} className="rounded-xl border border-[#CBD8D1] px-4 py-2 text-sm">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#18231D]">Customer Subscriptions</h3>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[#CBD8D1] bg-white px-3 py-1.5 text-sm"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="GRACE">Grace Period</option>
            <option value="EXPIRED">Expired</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>

        {subs.length === 0 ? (
          <EmptyState title="No Subscriptions" description="No customer subscriptions match this filter." />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-[#E2EAE5] bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2EAE5] bg-[#F4F7F5] text-xs uppercase text-[#5A6B62]">
                  <tr>
                    <th className="px-4 py-3">Account</th>
                    <th className="px-4 py-3">Plan / Cycle</th>
                    <th className="px-4 py-3">Status</th>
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
                          tone={s.status === "ACTIVE" ? "success" : s.status === "GRACE" ? "warning" : "danger"}
                        />
                      </td>
                      <td className="px-4 py-3 text-xs text-[#5A6B62]">
                        {new Date(s.renews_at).toLocaleDateString()}
                      </td>
                      {canWrite && (
                        <td className="px-4 py-3 text-right space-x-2">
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
                              updateCustomerSub(s.id, {
                                status: s.status === "ACTIVE" ? "EXPIRED" : "ACTIVE"
                              })
                            }
                            className="rounded-lg border border-[#CBD8D1] px-2.5 py-1 text-xs font-semibold"
                          >
                            {s.status === "ACTIVE" ? "Expire" : "Activate"}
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
    </div>
  );
}
