"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Building2,
  CreditCard,
  Database,
  LifeBuoy,
  TrendingUp,
  Users
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatNairaMinor } from "@/lib/types";
import {
  ErrorBanner,
  InteractiveBarChart,
  LoadingState,
  StatCard,
  StatusBadge
} from "../ui/Primitives";

interface OverviewData {
  kpis: {
    totalUsers: number;
    suspendedUsers: number;
    totalBusinesses: number;
    activeSubscriptions: number;
    expiredSubscriptions: number;
    mrrMinor: number;
    arrMinor: number;
    monthlyRevenueMinor: number;
    totalRevenueMinor: number;
    openTickets: number;
    errorsLast24h: number;
    latestBackup: {
      id: string;
      backup_type: string;
      status: string;
      size_bytes: number;
      completed_at: string | null;
    } | null;
  };
  planDistribution: Array<{ code: string; count: number }>;
  dailySeries: Array<{ label: string; amountMinor: number }>;
  recentPayments: Array<{
    id: string;
    reference: string;
    plan_code: string;
    provider: string;
    amount_minor: number;
    verification_status: string;
    refund_status: string;
    created_at: string;
  }>;
}

export function OverviewSection({ token }: { token: string }) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<OverviewData>("/api/admin/overview", { token });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overview metrics");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Querying real-time Cloud Firestore KPIs..." />;
  if (error) return <ErrorBanner message={error} onDismiss={() => setError(null)} />;
  if (!data) return null;

  const { kpis } = data;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Users"
          value={kpis.totalUsers.toLocaleString()}
          subtitle={`${kpis.suspendedUsers} suspended`}
          icon={Users}
          accent="deep"
        />
        <StatCard
          title="Registered Businesses"
          value={kpis.totalBusinesses.toLocaleString()}
          subtitle="Strict Firestore tenant isolation active"
          icon={Building2}
          accent="emerald"
        />
        <StatCard
          title="Active Subscriptions"
          value={kpis.activeSubscriptions.toLocaleString()}
          subtitle={`${kpis.expiredSubscriptions} expired / cancelled`}
          icon={CreditCard}
          accent="emerald"
        />
        <StatCard
          title="Estimated MRR"
          value={formatNairaMinor(kpis.mrrMinor)}
          subtitle={`ARR ${formatNairaMinor(kpis.arrMinor)}`}
          icon={TrendingUp}
          accent="deep"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Monthly Verified Revenue"
          value={formatNairaMinor(kpis.monthlyRevenueMinor)}
          subtitle={`All-time ${formatNairaMinor(kpis.totalRevenueMinor)}`}
          icon={TrendingUp}
          accent="emerald"
        />
        <StatCard
          title="Open Support Tickets"
          value={kpis.openTickets}
          subtitle="Awaiting or in progress"
          icon={LifeBuoy}
          accent={kpis.openTickets > 0 ? "amber" : "emerald"}
        />
        <StatCard
          title="24h Technical Errors"
          value={kpis.errorsLast24h}
          subtitle="Webhooks, Auth & Sync health"
          icon={Activity}
          accent={kpis.errorsLast24h > 0 ? "red" : "emerald"}
        />
        <StatCard
          title="Latest DB Backup"
          value={kpis.latestBackup ? kpis.latestBackup.status : "NONE"}
          subtitle={
            kpis.latestBackup?.completed_at
              ? new Date(kpis.latestBackup.completed_at).toLocaleString()
              : "Run backup verification in Backups tab"
          }
          icon={Database}
          accent={kpis.latestBackup?.status === "COMPLETED" ? "emerald" : "amber"}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[#18231D]">14-Day Verified Subscription Revenue</h3>
              <p className="text-xs text-[#5A6B62]">Calculated live from verified Paystack & Flutterwave payments</p>
            </div>
            <button
              type="button"
              onClick={load}
              className="rounded-lg border border-[#CBD8D1] px-3 py-1.5 text-xs font-semibold text-[#18231D] hover:bg-[#F4F7F5]"
            >
              Refresh
            </button>
          </div>
          <InteractiveBarChart
            data={data.dailySeries.map((d) => ({ label: d.label, value: d.amountMinor }))}
            formatValue={(v) => formatNairaMinor(v)}
          />
        </div>

        <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm">
          <h3 className="text-base font-bold text-[#18231D]">Plan Distribution</h3>
          <p className="text-xs text-[#5A6B62]">Current accounts across IBKHABUDGET tiers</p>
          <div className="mt-5 space-y-3">
            {data.planDistribution.length === 0 ? (
              <p className="text-sm text-[#5A6B62]">No active subscription records yet.</p>
            ) : (
              data.planDistribution.map((p) => {
                const maxCount = Math.max(1, ...data.planDistribution.map((x) => x.count));
                const widthPct = Math.round((p.count / maxCount) * 100);
                return (
                  <div key={p.code} className="space-y-1">
                    <div className="flex justify-between text-xs font-semibold text-[#18231D]">
                      <span>{p.code}</span>
                      <span>{p.count}</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F4F7F5]">
                      <div
                        style={{ width: `${widthPct}%` }}
                        className="h-full rounded-full bg-[#16A36A]"
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm">
        <h3 className="text-base font-bold text-[#18231D]">Recent Subscription Transactions</h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E2EAE5] text-xs uppercase text-[#5A6B62]">
              <tr>
                <th className="py-2.5 pr-4">Reference</th>
                <th className="py-2.5 pr-4">Plan</th>
                <th className="py-2.5 pr-4">Provider</th>
                <th className="py-2.5 pr-4">Amount</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F4F1]">
              {data.recentPayments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[#5A6B62]">
                    No subscription payments recorded yet.
                  </td>
                </tr>
              ) : (
                data.recentPayments.map((pay) => (
                  <tr key={pay.id}>
                    <td className="py-3 pr-4 font-mono text-xs font-semibold text-[#18231D]">
                      {pay.reference}
                    </td>
                    <td className="py-3 pr-4 font-medium">{pay.plan_code}</td>
                    <td className="py-3 pr-4">{pay.provider}</td>
                    <td className="py-3 pr-4 font-semibold">{formatNairaMinor(pay.amount_minor)}</td>
                    <td className="py-3 pr-4">
                      <StatusBadge
                        label={
                          pay.refund_status === "REFUNDED" ? "REFUNDED" : pay.verification_status
                        }
                        tone={
                          pay.refund_status === "REFUNDED"
                            ? "danger"
                            : pay.verification_status === "VERIFIED"
                              ? "success"
                              : "warning"
                        }
                      />
                    </td>
                    <td className="py-3 text-xs text-[#5A6B62]">
                      {new Date(pay.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
