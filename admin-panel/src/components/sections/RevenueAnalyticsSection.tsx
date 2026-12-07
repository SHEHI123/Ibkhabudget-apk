"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, TrendingUp } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatNairaMinor } from "@/lib/types";
import {
  ErrorBanner,
  InteractiveBarChart,
  LoadingState,
  StatCard
} from "../ui/Primitives";

interface AnalyticsResponse {
  period: string;
  totalNetRevenueMinor: number;
  refundedMinor: number;
  transactionCount: number;
  activeCount: number;
  expiredCount: number;
  series: Array<{ label: string; amountMinor: number; count: number }>;
  byProvider: Array<{ provider: string; amountMinor: number }>;
  byPlan: Array<{ planCode: string; amountMinor: number }>;
}

export function RevenueAnalyticsSection({ token }: { token: string }) {
  const [period, setPeriod] = useState<"DAILY" | "MONTHLY" | "ANNUAL">("MONTHLY");
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AnalyticsResponse>(`/api/admin/analytics?period=${period}`, {
        token
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load analytics");
    } finally {
      setLoading(false);
    }
  }, [token, period]);

  useEffect(() => {
    load();
  }, [load]);

  function exportCsv() {
    if (!data) return;
    const rows = [
      ["Period", "Verified Revenue (Minor)", "Transactions"],
      ...data.series.map((s) => [s.label, String(s.amountMinor), String(s.count)])
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ibkhabudget-revenue-${period.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4 shadow-sm">
        <div className="flex gap-2">
          {(["DAILY", "MONTHLY", "ANNUAL"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                period === p
                  ? "bg-[#123C2D] text-white"
                  : "bg-[#F4F7F5] text-[#5A6B62] hover:text-[#18231D]"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={!data}
          onClick={exportCsv}
          className="inline-flex items-center gap-2 rounded-xl border border-[#CBD8D1] px-4 py-2 text-xs font-semibold text-[#18231D] hover:bg-[#F4F7F5]"
        >
          <Download className="h-4 w-4" />
          Export CSV Report
        </button>
      </div>

      {loading ? (
        <LoadingState />
      ) : data ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Net Verified Revenue"
              value={formatNairaMinor(data.totalNetRevenueMinor)}
              subtitle={`${data.transactionCount} verified transactions`}
              icon={TrendingUp}
              accent="emerald"
            />
            <StatCard
              title="Refunded Amount"
              value={formatNairaMinor(data.refundedMinor)}
              icon={TrendingUp}
              accent="red"
            />
            <StatCard
              title="Active Subscribers"
              value={data.activeCount}
              icon={TrendingUp}
              accent="deep"
            />
            <StatCard
              title="Churned / Expired"
              value={data.expiredCount}
              icon={TrendingUp}
              accent="amber"
            />
          </div>

          <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm">
            <h3 className="text-base font-bold text-[#18231D]">{period} Revenue Trajectory</h3>
            <div className="mt-4">
              <InteractiveBarChart
                data={data.series.map((s) => ({
                  label: s.label,
                  value: s.amountMinor,
                  secondary: `${s.count} tx`
                }))}
                formatValue={(v) => formatNairaMinor(v)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm">
              <h4 className="font-bold text-[#18231D]">Revenue by Gateway</h4>
              <div className="mt-4 space-y-2.5 text-sm">
                {data.byProvider.length === 0 ? (
                  <p className="text-[#5A6B62]">No verified gateway transactions yet.</p>
                ) : (
                  data.byProvider.map((p) => (
                    <div key={p.provider} className="flex justify-between rounded-xl bg-[#F4F7F5] px-4 py-2.5">
                      <span className="font-semibold">{p.provider}</span>
                      <span className="font-bold text-[#123C2D]">{formatNairaMinor(p.amountMinor)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E2EAE5] bg-white p-6 shadow-sm">
              <h4 className="font-bold text-[#18231D]">Revenue by Subscription Tier</h4>
              <div className="mt-4 space-y-2.5 text-sm">
                {data.byPlan.length === 0 ? (
                  <p className="text-[#5A6B62]">No verified plan transactions yet.</p>
                ) : (
                  data.byPlan.map((p) => (
                    <div key={p.planCode} className="flex justify-between rounded-xl bg-[#F4F7F5] px-4 py-2.5">
                      <span className="font-semibold">{p.planCode}</span>
                      <span className="font-bold text-[#123C2D]">{formatNairaMinor(p.amountMinor)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
