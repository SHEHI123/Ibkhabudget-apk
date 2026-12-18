"use client";

import React, { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CreditCard,
  Package,
  Plus,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Wallet
} from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import {
  computePeriodFinancialSummary,
  formatDateTime,
  formatMoney
} from "@/lib/finance";
import { t } from "@/lib/i18n";

type RangeKey = "TODAY" | "WEEK" | "MONTH" | "ALL" | "CUSTOM";

export default function DashboardPage() {
  const {
    activeBusiness,
    businessSettings,
    branches,
    activeBranchId,
    branchFilterMode,
    products,
    sales,
    purchases,
    expenses,
    cashTransactions,
    cashShifts,
    customerDebts,
    debtPayments,
    supplierPayments,
    hasPermission,
    lang
  } = useWorkspace();

  const [range, setRange] = useState<RangeKey>("TODAY");
  const [customStart, setCustomStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));

  const currency = activeBusiness?.currencyCode ?? "NGN";

  const { startMs, endMs } = useMemo(() => {
    const now = new Date();
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
    if (range === "TODAY") {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      return { startMs: start, endMs: endOfToday };
    }
    if (range === "WEEK") {
      return { startMs: endOfToday - 7 * 86_400_000, endMs: endOfToday };
    }
    if (range === "MONTH") {
      const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
      return { startMs: start, endMs: endOfToday };
    }
    if (range === "CUSTOM") {
      const s = new Date(`${customStart}T00:00:00`).getTime() || 0;
      const e = new Date(`${customEnd}T23:59:59`).getTime() || endOfToday;
      return { startMs: s, endMs: e };
    }
    return { startMs: 0, endMs: Number.MAX_SAFE_INTEGER };
  }, [range, customStart, customEnd]);

  const filterSingleBranch = branchFilterMode === "ACTIVE" && branches.length > 1 && Boolean(activeBranchId);
  const inScopeBranch = useCallback(
    (bid?: string) => !filterSingleBranch || !bid || bid === activeBranchId,
    [filterSingleBranch, activeBranchId]
  );
  const activeBranchName =
    branches.find((b) => b.id === activeBranchId)?.name || "Main Branch";
  const openShift = cashShifts.find(
    (sh) => sh.status === "OPEN" && inScopeBranch(sh.branchId)
  );

  const metrics = useMemo(() => {
    const periodSales = sales.filter(
      (s) => inScopeBranch(s.branchId) && s.createdAt >= startMs && s.createdAt <= endMs
    );
    const completedSales = periodSales.filter((s) => s.status !== "REVERSED");
    const periodExpenses = expenses.filter(
      (e) => inScopeBranch(e.branchId) && e.transactionDate >= startMs && e.transactionDate <= endMs
    );
    const periodCash = cashTransactions.filter(
      (c) => inScopeBranch(c.branchId) && c.createdAt >= startMs && c.createdAt <= endMs
    );
    const scopedProducts = products.filter((p) => inScopeBranch(p.branchId));

    const activeProducts = scopedProducts.filter((p) => !p.archived);
    const lowStockCount = activeProducts.filter(
      (p) => p.quantity > 0 && p.quantity <= p.minStockLevel
    ).length;
    const outOfStockCount = activeProducts.filter((p) => p.quantity <= 0).length;

    const summary = computePeriodFinancialSummary({
      sales: periodSales,
      expenses: periodExpenses,
      cashTransactions: periodCash,
      products: scopedProducts,
      customerDebts,
      debtPayments,
      purchases: purchases.filter((p) => inScopeBranch(p.branchId)),
      supplierPayments
    });

    return { summary, lowStockCount, outOfStockCount, completedCount: completedSales.length };
  }, [
    sales,
    expenses,
    cashTransactions,
    products,
    customerDebts,
    debtPayments,
    purchases,
    supplierPayments,
    startMs,
    endMs,
    inScopeBranch
  ]);

  // Last 7 days bar chart data
  const chartDays = useMemo(() => {
    const out: Array<{ label: string; salesMinor: number; expenseMinor: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
      const dayEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
      const sMinor = sales
        .filter(
          (s) =>
            inScopeBranch(s.branchId) &&
            s.status !== "REVERSED" &&
            s.createdAt >= dayStart &&
            s.createdAt <= dayEnd
        )
        .reduce((a, s) => a + s.totalMinor, 0);
      const eMinor = expenses
        .filter(
          (e) =>
            inScopeBranch(e.branchId) &&
            e.transactionDate >= dayStart &&
            e.transactionDate <= dayEnd
        )
        .reduce((a, e) => a + e.amountMinor, 0);
      out.push({
        label: new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(d),
        salesMinor: sMinor,
        expenseMinor: eMinor
      });
    }
    return out;
  }, [sales, expenses, inScopeBranch]);

  const maxChart = Math.max(
    1,
    ...chartDays.map((d) => Math.max(d.salesMinor, d.expenseMinor))
  );

  const goalStats = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();

    let todaySalesMinor = 0;
    let monthSalesMinor = 0;
    for (const sale of sales) {
      if (sale.status === "REVERSED" || !inScopeBranch(sale.branchId)) continue;
      if (sale.createdAt >= monthStart && sale.createdAt <= endOfToday) {
        monthSalesMinor += sale.totalMinor;
        if (sale.createdAt >= todayStart) {
          todaySalesMinor += sale.totalMinor;
        }
      }
    }
    return {
      todaySalesMinor,
      monthSalesMinor,
      dailyTargetMinor: businessSettings?.dailySalesTargetMinor ?? 0,
      monthlyTargetMinor: businessSettings?.monthlySalesTargetMinor ?? 0
    };
  }, [sales, inScopeBranch, businessSettings]);

  const s = metrics.summary;

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-brand-deep via-[#0F3527] to-brand-deepDark p-6 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">
              {activeBusiness?.category} • {activeBusiness?.country} •{" "}
              {branchFilterMode === "ALL" ? "All Branches" : activeBranchName}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold sm:text-3xl">
                {activeBusiness?.name}
              </h1>
              {openShift && (
                <Link
                  href="/app/pos"
                  className="rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 ring-1 ring-emerald-400/40 hover:bg-emerald-500/30"
                >
                  Shift Open ({openShift.operatorName})
                </Link>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["TODAY", "WEEK", "MONTH", "ALL", "CUSTOM"] as RangeKey[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  range === key
                    ? "bg-brand-emerald text-white"
                    : "bg-white/10 text-emerald-100 hover:bg-white/20"
                }`}
              >
                {key === "TODAY"
                  ? "Today"
                  : key === "WEEK"
                    ? "7 Days"
                    : key === "MONTH"
                      ? "This Month"
                      : key === "ALL"
                        ? "All Time"
                        : "Custom"}
              </button>
            ))}
          </div>
        </div>

        {range === "CUSTOM" && (
          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-white"
            />
            <span>to</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-white"
            />
          </div>
        )}
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: t(lang, "dash_today_sales"),
            val: formatMoney(s.netSalesMinor, currency),
            sub: `${metrics.completedCount} completed invoice(s)`,
            icon: TrendingUp,
            tone: "text-brand-emerald"
          },
          {
            label: t(lang, "dash_net_profit"),
            val: formatMoney(s.netProfitMinor, currency),
            sub: `Margin ${s.netMarginPercent}% • Gross ${formatMoney(s.grossProfitMinor, currency)}`,
            icon: BarChart3,
            tone: s.netProfitMinor >= 0 ? "text-brand-emerald" : "text-red-600"
          },
          {
            label: t(lang, "dash_cash_position"),
            val: formatMoney(s.cashPositionMinor, currency),
            sub: `In: ${formatMoney(s.totalCashInflowMinor, currency, true)} • Out: ${formatMoney(s.totalCashOutflowMinor, currency, true)}`,
            icon: Wallet,
            tone: "text-teal-600"
          },
          {
            label: t(lang, "dash_stock_value"),
            val: formatMoney(s.stockValuationMinor, currency),
            sub: `${metrics.lowStockCount} low • ${metrics.outOfStockCount} out of stock`,
            icon: Package,
            tone: "text-amber-600"
          }
        ].map((tile) => {
          const Icon = tile.icon;
          return (
            <div
              key={tile.label}
              className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-brand-muted dark:text-brand-darkMuted">
                  {tile.label}
                </span>
                <Icon className={`h-4 w-4 ${tile.tone}`} />
              </div>
              <p className={`mt-2 font-mono text-2xl font-bold tabular-nums ${tile.tone}`}>
                {tile.val}
              </p>
              <p className="mt-1 text-xs text-brand-muted dark:text-brand-darkMuted">{tile.sub}</p>
            </div>
          );
        })}
      </div>

      {(goalStats.dailyTargetMinor > 0 || goalStats.monthlyTargetMinor > 0) && (
        <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold">Sales Goal Progress</h2>
              <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
                Live revenue pacing against configured branch targets
              </p>
            </div>
            <Link
              href="/app/settings"
              className="text-xs font-semibold text-brand-emerald hover:underline"
            >
              Edit Targets →
            </Link>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {[
              {
                label: "Daily Target",
                actualMinor: goalStats.todaySalesMinor,
                targetMinor: goalStats.dailyTargetMinor
              },
              {
                label: "Monthly Target",
                actualMinor: goalStats.monthSalesMinor,
                targetMinor: goalStats.monthlyTargetMinor
              }
            ]
              .filter((g) => g.targetMinor > 0)
              .map((g) => {
                const rawPct = Math.round((g.actualMinor / g.targetMinor) * 100);
                const barPct = Math.min(100, Math.max(0, rawPct));
                const reached = g.actualMinor >= g.targetMinor;
                const remainingMinor = Math.max(0, g.targetMinor - g.actualMinor);
                return (
                  <div
                    key={g.label}
                    className="rounded-xl border border-brand-border bg-brand-bg/50 p-4 dark:border-brand-darkBorder dark:bg-brand-darkBg/60"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-brand-muted dark:text-brand-darkMuted">
                        {g.label}
                      </span>
                      <StatusPill
                        label={reached ? "Target Reached" : `${rawPct}% achieved`}
                        tone={reached ? "success" : "neutral"}
                      />
                    </div>
                    <p className="mt-2 font-mono text-sm font-bold tabular-nums">
                      {formatMoney(g.actualMinor, currency)}{" "}
                      <span className="text-xs font-normal text-brand-muted">
                        / {formatMoney(g.targetMinor, currency)}
                      </span>
                    </p>
                    <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-brand-border dark:bg-brand-darkBorder">
                      <div
                        style={{ width: `${barPct}%` }}
                        className={`h-full rounded-full transition-all ${
                          reached ? "bg-brand-emerald" : "bg-emerald-500"
                        }`}
                      />
                    </div>
                    <p className="mt-2 text-xs text-brand-muted dark:text-brand-darkMuted">
                      {reached
                        ? `Surpassed by ${formatMoney(g.actualMinor - g.targetMinor, currency)}`
                        : `${formatMoney(remainingMinor, currency)} remaining to reach goal`}
                    </p>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Secondary Metrics + Quick Actions */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold">7-Day Sales vs. Expenses</h2>
            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-brand-emerald" /> Sales
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Expenses
              </span>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-7 items-end gap-3 h-44">
            {chartDays.map((d) => {
              const sPct = Math.max(4, Math.round((d.salesMinor / maxChart) * 100));
              const ePct = Math.max(4, Math.round((d.expenseMinor / maxChart) * 100));
              return (
                <div key={d.label} className="flex h-full flex-col items-center justify-end gap-1.5">
                  <div className="flex w-full flex-1 items-end justify-center gap-1">
                    <div
                      title={`Sales: ${formatMoney(d.salesMinor, currency)}`}
                      style={{ height: `${sPct}%` }}
                      className="w-3 rounded-t-md bg-brand-emerald transition-all sm:w-4"
                    />
                    <div
                      title={`Expenses: ${formatMoney(d.expenseMinor, currency)}`}
                      style={{ height: `${ePct}%` }}
                      className="w-3 rounded-t-md bg-amber-500 transition-all sm:w-4"
                    />
                  </div>
                  <span className="text-[11px] font-medium text-brand-muted dark:text-brand-darkMuted">
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-brand-border bg-white p-4 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
              <p className="text-xs font-semibold text-brand-muted dark:text-brand-darkMuted">
                {t(lang, "dash_customer_debts")}
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-amber-600 tabular-nums">
                {formatMoney(s.customerOutstandingDebtMinor, currency)}
              </p>
            </div>
            <div className="rounded-2xl border border-brand-border bg-white p-4 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
              <p className="text-xs font-semibold text-brand-muted dark:text-brand-darkMuted">
                {t(lang, "dash_today_expenses")}
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-red-600 tabular-nums">
                {formatMoney(s.operatingExpensesMinor, currency)}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
            <h2 className="font-display text-base font-bold">Quick Actions</h2>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {[
                { href: "/app/pos", label: "POS Checkout", icon: ShoppingCart, perm: "POS" as const },
                { href: "/app/inventory", label: "Add Product", icon: Plus, perm: "INVENTORY" as const },
                { href: "/app/purchases", label: "New Purchase", icon: ShoppingBag, perm: "PURCHASES" as const },
                { href: "/app/expenses", label: "Log Expense", icon: Receipt, perm: "EXPENSES" as const },
                { href: "/app/customers", label: "Collect Debt", icon: CreditCard, perm: "CUSTOMERS" as const },
                { href: "/app/reports", label: "Export Reports", icon: ArrowUpRight, perm: "REPORTS" as const }
              ]
                .filter((qa) => hasPermission(qa.perm))
                .map((qa) => {
                  const Icon = qa.icon;
                  return (
                    <Link
                      key={qa.href}
                      href={qa.href}
                      className="flex items-center gap-2 rounded-xl border border-brand-border bg-brand-bg px-3 py-2.5 text-xs font-semibold hover:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
                    >
                      <Icon className="h-4 w-4 text-brand-emerald" />
                      {qa.label}
                    </Link>
                  );
                })}
            </div>
          </div>
        </div>
      </div>

      {/* Low Stock Warning + Recent Transactions */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold">Recent Sales</h2>
            <Link href="/app/sales" className="text-xs font-semibold text-brand-emerald hover:underline">
              View All
            </Link>
          </div>
          <div className="mt-4 space-y-2.5">
            {sales.filter((s) => inScopeBranch(s.branchId)).length === 0 ? (
              <p className="text-sm text-brand-muted dark:text-brand-darkMuted">
                No sales recorded yet. Open POS Checkout to complete your first sale.
              </p>
            ) : (
              sales
                .filter((s) => inScopeBranch(s.branchId))
                .slice(0, 6)
                .map((sale) => (
                <div
                  key={sale.id}
                  className="flex items-center justify-between rounded-xl border border-brand-border/70 bg-brand-bg/60 px-3.5 py-2.5 dark:border-brand-darkBorder dark:bg-brand-darkBg"
                >
                  <div>
                    <p className="text-sm font-semibold">
                      {sale.invoiceNumber} • {sale.customerName}
                    </p>
                    <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
                      {formatDateTime(sale.createdAt)} • {sale.paymentMethod}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-sm font-bold tabular-nums">
                      {formatMoney(sale.totalMinor, currency)}
                    </p>
                    <StatusPill
                      label={sale.status}
                      tone={
                        sale.status === "COMPLETED"
                          ? "success"
                          : sale.status === "REVERSED"
                            ? "danger"
                            : "warning"
                      }
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <AlertTriangle className="h-4 w-4 text-amber-500" /> Stock Alerts
            </h2>
            {hasPermission("INVENTORY") && (
              <Link href="/app/inventory" className="text-xs font-semibold text-brand-emerald hover:underline">
                Manage Stock
              </Link>
            )}
          </div>
          <div className="mt-4 space-y-2.5">
            {products.filter((p) => inScopeBranch(p.branchId) && !p.archived && p.quantity <= p.minStockLevel).length === 0 ? (
              <p className="text-sm text-brand-muted dark:text-brand-darkMuted">
                All active products are healthy and above minimum stock levels.
              </p>
            ) : (
              products
                .filter((p) => inScopeBranch(p.branchId) && !p.archived && p.quantity <= p.minStockLevel)
                .slice(0, 6)
                .map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-brand-border/70 bg-brand-bg/60 px-3.5 py-2.5 dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  >
                    <div>
                      <p className="text-sm font-semibold">{p.name}</p>
                      <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
                        Min level: {p.minStockLevel} {p.unit}
                      </p>
                    </div>
                    <StatusPill
                      label={p.quantity <= 0 ? "OUT OF STOCK" : `${p.quantity} ${p.unit} left`}
                      tone={p.quantity <= 0 ? "danger" : "warning"}
                    />
                  </div>
                ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
