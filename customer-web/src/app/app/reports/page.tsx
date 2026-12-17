"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Building2,
  Crown,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Lock,
  TrendingUp,
  Users,
  Wallet
} from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { isUnlimitedQuota } from "@/lib/entitlements";
import {
  exportCashShiftZReportPdf,
  exportExcelXlsx,
  exportMultiSheetExcelXlsx,
  exportTablePdf
} from "@/lib/exports";
import {
  computeBranchComparison,
  computeDeadAndExpiringStock,
  computeDebtAging,
  computeExpenseBreakdown,
  computePeriodFinancialSummary,
  computeProductIntelligence,
  computeStaffPerformance,
  computeTaxSummary,
  formatDateOnly,
  formatDateTime,
  formatMoney
} from "@/lib/finance";
import { fetchOwnedMultiShopMetrics, MultiShopSummaryRow } from "@/lib/workspace-service";

type PeriodFilter = "TODAY" | "7D" | "30D" | "THIS_MONTH" | "CUSTOM" | "ALL";
type ReportTab = "OVERVIEW" | "EXPENSES_DEBT" | "DEEP_ANALYTICS" | "EXECUTIVE";

function LockBanner({
  tierLabel,
  title,
  description
}: {
  tierLabel: string;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-amber-200/70 p-2 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200">
          <Lock className="h-5 w-5" />
        </div>
        <div>
          <span className="inline-block rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:bg-amber-900 dark:text-amber-100">
            {tierLabel}
          </span>
          <h3 className="mt-1 font-display text-base font-bold">{title}</h3>
          <p className="mt-0.5 text-xs opacity-90">{description}</p>
        </div>
      </div>
      <Link
        href="/app/billing"
        className="inline-flex items-center gap-1.5 rounded-xl bg-brand-deep px-4 py-2 text-xs font-bold text-white hover:bg-brand-deepHover dark:bg-brand-emerald"
      >
        <Crown className="h-3.5 w-3.5" /> Upgrade Plan
      </Link>
    </div>
  );
}

export default function ReportsPage() {
  const {
    db,
    firebaseUser,
    businesses,
    activeBusiness,
    branches,
    activeBranchId,
    branchFilterMode,
    products,
    sales,
    saleItems,
    purchases,
    supplierPayments,
    customerDebts,
    debtPayments,
    expenses,
    cashTransactions,
    cashShifts,
    branchTransfers,
    entitlements,
    monthlyExportCount,
    monthlyExportLimit,
    consumeExportQuota,
    currentRoleCode,
    hasPermission
  } = useWorkspace();

  const [tab, setTab] = useState<ReportTab>("OVERVIEW");
  const [period, setPeriod] = useState<PeriodFilter>("30D");
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date(Date.now() - 30 * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [multiShopRows, setMultiShopRows] = useState<MultiShopSummaryRow[]>([]);
  const [loadingMultiShop, setLoadingMultiShop] = useState(false);

  const currency = activeBusiness?.currencyCode ?? "NGN";
  const planCode = entitlements.effectivePlanCode;
  const caps = entitlements.capabilities;
  const exportLimited = !isUnlimitedQuota(entitlements.limits.monthlyExportLimit);

  const filterSingleBranch =
    branchFilterMode === "ACTIVE" && branches.length > 1 && Boolean(activeBranchId);
  const inScopeBranch = (bid?: string) => !filterSingleBranch || !bid || bid === activeBranchId;
  const branchScopeLabel =
    branchFilterMode === "ALL" || branches.length <= 1
      ? "All Branches"
      : branches.find((b) => b.id === activeBranchId)?.name ?? "Selected Branch";

  const { startMs, endMs } = useMemo(() => {
    const now = new Date();
    const endOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      23,
      59,
      59,
      999
    ).getTime();
    if (period === "TODAY") {
      return {
        startMs: new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(),
        endMs: endOfToday
      };
    }
    if (period === "7D") return { startMs: endOfToday - 7 * 86_400_000, endMs: endOfToday };
    if (period === "30D") return { startMs: endOfToday - 30 * 86_400_000, endMs: endOfToday };
    if (period === "THIS_MONTH") {
      return {
        startMs: new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
        endMs: endOfToday
      };
    }
    if (period === "CUSTOM") {
      const s = new Date(`${customStart}T00:00:00`).getTime() || 0;
      const e = new Date(`${customEnd}T23:59:59`).getTime() || endOfToday;
      return { startMs: Math.min(s, e), endMs: Math.max(s, e) };
    }
    return { startMs: 0, endMs: Number.MAX_SAFE_INTEGER };
  }, [period, customStart, customEnd]);

  const scopedSales = useMemo(
    () =>
      sales.filter(
        (s) => inScopeBranch(s.branchId) && s.createdAt >= startMs && s.createdAt <= endMs
      ),
    [sales, startMs, endMs, filterSingleBranch, activeBranchId]
  );
  const scopedExpenses = useMemo(
    () =>
      expenses.filter((e) => {
        const ts = e.transactionDate || e.createdAt;
        return inScopeBranch(e.branchId) && ts >= startMs && ts <= endMs;
      }),
    [expenses, startMs, endMs, filterSingleBranch, activeBranchId]
  );
  const scopedCash = useMemo(
    () =>
      cashTransactions.filter(
        (c) => inScopeBranch(c.branchId) && c.createdAt >= startMs && c.createdAt <= endMs
      ),
    [cashTransactions, startMs, endMs, filterSingleBranch, activeBranchId]
  );
  const scopedProducts = useMemo(
    () => products.filter((p) => inScopeBranch(p.branchId)),
    [products, filterSingleBranch, activeBranchId]
  );
  const scopedPurchases = useMemo(
    () => purchases.filter((p) => inScopeBranch(p.branchId)),
    [purchases, filterSingleBranch, activeBranchId]
  );

  const summary = useMemo(
    () =>
      computePeriodFinancialSummary({
        sales: scopedSales,
        expenses: scopedExpenses,
        cashTransactions: scopedCash,
        products: scopedProducts,
        customerDebts,
        debtPayments,
        purchases: scopedPurchases,
        supplierPayments
      }),
    [
      scopedSales,
      scopedExpenses,
      scopedCash,
      scopedProducts,
      customerDebts,
      debtPayments,
      scopedPurchases,
      supplierPayments
    ]
  );

  const taxSummary = useMemo(() => computeTaxSummary(scopedSales), [scopedSales]);
  const expenseBreakdown = useMemo(
    () => computeExpenseBreakdown(scopedExpenses),
    [scopedExpenses]
  );
  const debtAging = useMemo(
    () => computeDebtAging(customerDebts, debtPayments),
    [customerDebts, debtPayments]
  );
  const productIntel = useMemo(
    () => computeProductIntelligence(scopedSales, saleItems),
    [scopedSales, saleItems]
  );
  const deadAndExpiring = useMemo(
    () => computeDeadAndExpiringStock(scopedProducts, sales.filter((s) => inScopeBranch(s.branchId)), saleItems),
    [scopedProducts, sales, saleItems, filterSingleBranch, activeBranchId]
  );
  const staffPerf = useMemo(() => computeStaffPerformance(scopedSales), [scopedSales]);

  // Branch comparison uses all branches across the period
  const branchComparison = useMemo(
    () =>
      computeBranchComparison({
        branches,
        sales: sales.filter((s) => s.createdAt >= startMs && s.createdAt <= endMs),
        expenses: expenses.filter((e) => {
          const ts = e.transactionDate || e.createdAt;
          return ts >= startMs && ts <= endMs;
        }),
        products
      }),
    [branches, sales, expenses, products, startMs, endMs]
  );

  const ownedBusinesses = useMemo(
    () => businesses.filter((b) => b.ownerUserId === firebaseUser?.uid),
    [businesses, firebaseUser?.uid]
  );

  useEffect(() => {
    if (
      tab !== "EXECUTIVE" ||
      !caps.featureBranchTransfers ||
      !db ||
      ownedBusinesses.length === 0
    ) {
      return;
    }
    let cancelled = false;
    setLoadingMultiShop(true);
    fetchOwnedMultiShopMetrics(db, ownedBusinesses, startMs)
      .then((rows) => {
        if (!cancelled) setMultiShopRows(rows);
      })
      .finally(() => {
        if (!cancelled) setLoadingMultiShop(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, caps.featureBranchTransfers, db, ownedBusinesses, startMs]);

  const pnlRows: Array<[string, number]> = [
    ["Gross Sales Revenue", summary.grossSalesMinor],
    ["Discounts Allowed", -summary.discountsMinor],
    ["Returns / Reversals", -summary.refundsMinor],
    ["Net Sales Revenue", summary.netSalesMinor],
    ["Cost of Goods Sold (COGS)", -summary.cogsMinor],
    ["Gross Profit", summary.grossProfitMinor],
    ["Operating Expenses", -summary.operatingExpensesMinor],
    ["Net Profit", summary.netProfitMinor]
  ];

  function handleExportAuditPackXlsx() {
    if (!caps.featureAuditExport || !consumeExportQuota()) return;
    exportMultiSheetExcelXlsx({
      fileNamePrefix: "IBKHA_Audit_Pack",
      businessName: activeBusiness?.name || "IBKHABUDGET",
      sheets: [
        {
          sheetTitle: "Summary PnL",
          subtitle: `Profit & Loss (${period} • ${branchScopeLabel})`,
          headers: ["Line Item", `Amount (${currency})`],
          rows: [
            ...pnlRows.map(([k, v]) => [k, (v / 100).toFixed(2)]),
            ["VAT Collected", (taxSummary.vatCollectedMinor / 100).toFixed(2)],
            ["Stock Cost Value", (summary.stockValuationMinor / 100).toFixed(2)],
            ["Customer Debt", (summary.customerOutstandingDebtMinor / 100).toFixed(2)],
            ["Supplier Payable", (summary.supplierOutstandingDebtMinor / 100).toFixed(2)]
          ],
          numericColumns: [1]
        },
        {
          sheetTitle: "Sales Ledger",
          subtitle: `${scopedSales.length} invoices (${branchScopeLabel})`,
          headers: ["Date", "Invoice", "Customer", "Cashier", "Status", `Total (${currency})`, `Cost (${currency})`, `VAT (${currency})`],
          rows: scopedSales.map((s) => [
            formatDateTime(s.createdAt),
            s.invoiceNumber,
            s.customerName,
            s.cashierName,
            s.status,
            (s.totalMinor / 100).toFixed(2),
            (s.totalCostMinor / 100).toFixed(2),
            (s.taxMinor / 100).toFixed(2)
          ]),
          numericColumns: [5, 6, 7]
        },
        {
          sheetTitle: "Expenses",
          subtitle: `${scopedExpenses.length} expenses (${branchScopeLabel})`,
          headers: ["Date", "Title", "Category", "Method", `Amount (${currency})`],
          rows: scopedExpenses.map((e) => [
            formatDateOnly(e.transactionDate || e.createdAt),
            e.title,
            e.categoryName,
            e.paymentMethod,
            (e.amountMinor / 100).toFixed(2)
          ]),
          numericColumns: [4]
        },
        {
          sheetTitle: "Stock Valuation",
          subtitle: `Active Products (${branchScopeLabel})`,
          headers: ["Product", "SKU", "Qty", "Unit", `Unit Cost (${currency})`, `Total Value (${currency})`],
          rows: scopedProducts
            .filter((p) => !p.archived)
            .map((p) => [
              p.name,
              p.sku,
              String(p.quantity),
              p.unit,
              (p.purchasePriceMinor / 100).toFixed(2),
              ((Math.max(0, p.quantity) * p.purchasePriceMinor) / 100).toFixed(2)
            ]),
          numericColumns: [2, 4, 5]
        },
        {
          sheetTitle: "Debt Aging",
          subtitle: `Receivables Aging Schedule`,
          headers: ["Bucket", "Accounts", `Outstanding (${currency})`],
          rows: debtAging.buckets.map((b) => [
            b.label,
            String(b.count),
            (b.amountMinor / 100).toFixed(2)
          ]),
          numericColumns: [1, 2]
        },
        {
          sheetTitle: "Branch PnL",
          subtitle: `Branch Comparison (${period})`,
          headers: ["Branch", "Sales", `Net Sales (${currency})`, `Expenses (${currency})`, `Net Profit (${currency})`],
          rows: branchComparison.map((b) => [
            b.branchName,
            String(b.salesCount),
            (b.netSalesMinor / 100).toFixed(2),
            (b.expensesMinor / 100).toFixed(2),
            (b.netProfitMinor / 100).toFixed(2)
          ]),
          numericColumns: [1, 2, 3, 4]
        }
      ]
    });
  }

  if (!hasPermission("REPORTS")) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        <p className="font-display text-base font-bold">Financial Reports Restricted</p>
        <p className="mt-1 text-xs">
          Your current role ({currentRoleCode}) does not include financial report access.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Reports &amp; Business Intelligence</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            Scope: <strong>{branchScopeLabel}</strong> • P&amp;L, Tax, Debt Aging, Product Margins,
            Cash Shifts &amp; Accountant Audit Packs
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(["TODAY", "7D", "30D", "THIS_MONTH", "CUSTOM", "ALL"] as PeriodFilter[]).map((p) => {
            const starterGated = (p === "THIS_MONTH" || p === "CUSTOM") && !caps.featureStarterReports;
            return (
              <button
                key={p}
                type="button"
                onClick={() => {
                  if (starterGated) {
                    setTab("EXPENSES_DEBT");
                    return;
                  }
                  setPeriod(p);
                }}
                className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  period === p
                    ? "bg-brand-deep text-white dark:bg-brand-emerald"
                    : "border border-brand-border bg-white text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                }`}
              >
                {starterGated && <Lock className="h-3 w-3 text-amber-500" />}
                {p === "TODAY"
                  ? "Today"
                  : p === "7D"
                    ? "7 Days"
                    : p === "30D"
                      ? "30 Days"
                      : p === "THIS_MONTH"
                        ? "This Month"
                        : p === "CUSTOM"
                          ? "Custom"
                          : "All Time"}
              </button>
            );
          })}
        </div>
      </div>

      {period === "CUSTOM" && caps.featureStarterReports && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-brand-border bg-white p-3.5 text-xs dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          <span className="font-bold">Custom Range:</span>
          <input
            type="date"
            aria-label="Report start date"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            className="rounded-lg border border-brand-border bg-brand-bg px-2.5 py-1.5 dark:border-brand-darkBorder dark:bg-brand-darkBg"
          />
          <span>to</span>
          <input
            type="date"
            aria-label="Report end date"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            className="rounded-lg border border-brand-border bg-brand-bg px-2.5 py-1.5 dark:border-brand-darkBorder dark:bg-brand-darkBg"
          />
        </div>
      )}

      {/* Tiered Report Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-brand-border pb-3 dark:border-brand-darkBorder">
        {(
          [
            { id: "OVERVIEW", label: "Overview & P&L", gated: false },
            { id: "EXPENSES_DEBT", label: "Expenses & Debt Aging (Starter+)", gated: !caps.featureStarterReports },
            { id: "DEEP_ANALYTICS", label: "Margins, Dead Stock & Shifts (Pro+)", gated: !caps.featureDeepAnalytics },
            {
              id: "EXECUTIVE",
              label: "Branches, Multi-Shop & Audit Pack (Business+)",
              gated: !caps.featureBranchTransfers && !caps.featureAuditExport
            }
          ] as Array<{ id: ReportTab; label: string; gated: boolean }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              tab === item.id
                ? "bg-brand-deep text-white dark:bg-brand-emerald"
                : "border border-brand-border bg-white text-brand-muted hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface"
            }`}
          >
            {item.gated && <Lock className="h-3 w-3 text-amber-500" />}
            {item.label}
          </button>
        ))}
      </div>

      {/* Export Quota Meter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-border bg-white p-4 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
        <div className="text-xs">
          <span className="font-bold">Monthly Export Quota ({planCode}):</span>{" "}
          {exportLimited ? (
            <span>
              <strong>{monthlyExportCount}</strong> / {monthlyExportLimit} used this month
            </span>
          ) : (
            <span className="font-semibold text-brand-emerald">Unlimited PDF &amp; Excel Exports</span>
          )}
        </div>
        {exportLimited && (
          <Link
            href="/app/billing"
            className="rounded-lg bg-brand-emerald px-3 py-1.5 text-xs font-bold text-white"
          >
            Upgrade Export Quota
          </Link>
        )}
      </div>

      {tab === "OVERVIEW" && (
        <>
          {/* P&L Statement */}
          <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-border pb-3 dark:border-brand-darkBorder">
              <div>
                <h2 className="flex items-center gap-2 font-display text-base font-bold">
                  <TrendingUp className="h-4 w-4 text-brand-emerald" /> Profit &amp; Loss Statement ({period})
                </h2>
                <p className="text-xs text-brand-muted">
                  Gross Margin {summary.grossMarginPercent}% • Net Margin {summary.netMarginPercent}%
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!consumeExportQuota()) return;
                    exportTablePdf({
                      business: activeBusiness,
                      title: "Profit & Loss Statement",
                      subtitle: `Period: ${period} • ${branchScopeLabel}`,
                      headers: ["Line Item", "Amount"],
                      rows: pnlRows.map(([label, val]) => [label, formatMoney(val, currency)]),
                      summaryHighlights: [
                        ["Net Sales", formatMoney(summary.netSalesMinor, currency)],
                        ["Gross Profit", formatMoney(summary.grossProfitMinor, currency)],
                        ["Expenses", formatMoney(summary.operatingExpensesMinor, currency)],
                        ["Net Profit", formatMoney(summary.netProfitMinor, currency)]
                      ],
                      rightAlignedColumns: [1]
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-brand-border px-3 py-1.5 text-xs font-semibold dark:border-brand-darkBorder"
                >
                  <FileText className="h-3.5 w-3.5 text-red-600" /> P&amp;L PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!consumeExportQuota()) return;
                    exportExcelXlsx({
                      fileNamePrefix: "IBKHA_PnL",
                      sheetTitle: "Profit and Loss",
                      businessName: activeBusiness?.name || "IBKHABUDGET",
                      subtitle: `Profit & Loss (${period} • ${branchScopeLabel}) - ${currency}`,
                      headers: ["Line Item", `Amount (${currency})`],
                      rows: pnlRows.map(([label, val]) => [label, (val / 100).toFixed(2)]),
                      numericColumns: [1]
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-brand-deep px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> P&amp;L Excel (.xlsx)
                </button>
              </div>
            </div>

            <div className="mt-3 divide-y divide-brand-border text-sm dark:divide-brand-darkBorder">
              {pnlRows.map(([label, val]) => {
                const bold =
                  label === "Net Sales Revenue" ||
                  label === "Gross Profit" ||
                  label === "Net Profit";
                return (
                  <div
                    key={label}
                    className={`flex items-center justify-between py-2.5 ${
                      bold ? "font-bold text-brand-deep dark:text-white" : ""
                    }`}
                  >
                    <span>{label}</span>
                    <span
                      className={`font-mono tabular-nums ${
                        label === "Net Profit"
                          ? val >= 0
                            ? "text-brand-emerald"
                            : "text-red-600"
                          : ""
                      }`}
                    >
                      {formatMoney(val, currency)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* VAT / Tax Summary (Starter+) */}
          {caps.featureStarterReports ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-brand-border bg-white p-4 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                <p className="text-xs text-brand-muted">Taxable Sales Volume</p>
                <p className="mt-1 font-mono text-lg font-bold">
                  {formatMoney(taxSummary.taxableSalesMinor, currency)}
                </p>
              </div>
              <div className="rounded-2xl border border-brand-border bg-white p-4 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                <p className="text-xs text-brand-muted">VAT / Sales Tax Collected</p>
                <p className="mt-1 font-mono text-lg font-bold text-brand-emerald">
                  {formatMoney(taxSummary.vatCollectedMinor, currency)}
                </p>
              </div>
              <div className="rounded-2xl border border-brand-border bg-white p-4 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                <p className="text-xs text-brand-muted">Taxed Invoices</p>
                <p className="mt-1 font-mono text-lg font-bold">
                  {taxSummary.taxedInvoicesCount}
                </p>
              </div>
            </div>
          ) : (
            <LockBanner
              tierLabel="Starter+ Feature"
              title="VAT & Tax Collected Summary"
              description="Upgrade to Starter or higher for automatic VAT/Sales Tax remittance summaries, expense breakdowns, and debt aging."
            />
          )}

          {/* Cash Flow & Working Capital */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
              <div className="flex items-center justify-between pb-3">
                <h2 className="flex items-center gap-2 font-display text-base font-bold">
                  <BarChart3 className="h-4 w-4 text-brand-emerald" /> Cash Flow Breakdown
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    if (!consumeExportQuota()) return;
                    exportExcelXlsx({
                      fileNamePrefix: "IBKHA_CashFlow",
                      sheetTitle: "Cash Flow",
                      businessName: activeBusiness?.name || "IBKHABUDGET",
                      subtitle: `Cash Ledger (${period} • ${branchScopeLabel})`,
                      headers: ["Date", "Direction", "Source", "Method", `Amount (${currency})`, "Description"],
                      rows: scopedCash.map((c) => [
                        formatDateTime(c.createdAt),
                        c.direction,
                        c.sourceType,
                        c.paymentMethod,
                        (c.amountMinor / 100).toFixed(2),
                        c.description
                      ]),
                      numericColumns: [4]
                    });
                  }}
                  className="rounded-lg border border-brand-border px-2.5 py-1 text-xs font-semibold dark:border-brand-darkBorder"
                >
                  Export Cash .xlsx
                </button>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-brand-muted">Cash Received</span>
                  <span className="font-mono font-semibold">
                    {formatMoney(summary.cashReceivedMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-brand-muted">Transfer Received</span>
                  <span className="font-mono font-semibold">
                    {formatMoney(summary.transferReceivedMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-brand-muted">Card / Split Received</span>
                  <span className="font-mono font-semibold">
                    {formatMoney(summary.cardReceivedMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-brand-border pt-2 font-semibold dark:border-brand-darkBorder">
                  <span>Total Inflows</span>
                  <span className="font-mono text-brand-emerald">
                    {formatMoney(summary.totalCashInflowMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Total Outflows</span>
                  <span className="font-mono text-red-600">
                    -{formatMoney(summary.totalCashOutflowMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-brand-border pt-2 font-bold dark:border-brand-darkBorder">
                  <span>Net Cash Position</span>
                  <span className="font-mono">{formatMoney(summary.cashPositionMinor, currency)}</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
              <div className="flex items-center justify-between pb-3">
                <h2 className="font-display text-base font-bold">Working Capital &amp; Valuation</h2>
                <button
                  type="button"
                  onClick={() => {
                    if (!consumeExportQuota()) return;
                    exportTablePdf({
                      business: activeBusiness,
                      title: "Stock Valuation Summary",
                      subtitle: `Active Products (${branchScopeLabel})`,
                      headers: ["Product", "Qty", "Cost", "Total Cost Value"],
                      rows: scopedProducts
                        .filter((p) => !p.archived)
                        .map((p) => [
                          p.name,
                          `${p.quantity} ${p.unit}`,
                          formatMoney(p.purchasePriceMinor, currency),
                          formatMoney(Math.max(0, p.quantity) * p.purchasePriceMinor, currency)
                        ]),
                      rightAlignedColumns: [1, 2, 3]
                    });
                  }}
                  className="rounded-lg border border-brand-border px-2.5 py-1 text-xs font-semibold dark:border-brand-darkBorder"
                >
                  Stock PDF
                </button>
              </div>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between rounded-xl bg-brand-bg p-3 dark:bg-brand-darkBg">
                  <span>Current Inventory Cost Value</span>
                  <span className="font-mono font-bold text-brand-emerald">
                    {formatMoney(summary.stockValuationMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between rounded-xl bg-brand-bg p-3 dark:bg-brand-darkBg">
                  <span>Customer Outstanding Debt</span>
                  <span className="font-mono font-bold text-red-600">
                    {formatMoney(summary.customerOutstandingDebtMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between rounded-xl bg-brand-bg p-3 dark:bg-brand-darkBg">
                  <span>Supplier Payable Balance</span>
                  <span className="font-mono font-bold text-amber-600">
                    {formatMoney(summary.supplierOutstandingDebtMinor, currency)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Recent Cash Ledger */}
          <div className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
            <div className="border-b border-brand-border px-5 py-3 dark:border-brand-darkBorder">
              <h2 className="font-display text-sm font-bold">
                Cash Ledger Entries ({scopedCash.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-brand-border bg-brand-bg uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Direction</th>
                    <th className="px-4 py-2.5">Source</th>
                    <th className="px-4 py-2.5">Method</th>
                    <th className="px-4 py-2.5">Description</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
                  {scopedCash.slice(0, 60).map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5 text-brand-muted">{formatDateTime(c.createdAt)}</td>
                      <td className="px-4 py-2.5">
                        <StatusPill
                          label={c.direction}
                          tone={c.direction === "INFLOW" ? "success" : "danger"}
                        />
                      </td>
                      <td className="px-4 py-2.5 font-mono">{c.sourceType}</td>
                      <td className="px-4 py-2.5">{c.paymentMethod}</td>
                      <td className="px-4 py-2.5">{c.description}</td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-bold ${
                          c.direction === "INFLOW" ? "text-brand-emerald" : "text-red-600"
                        }`}
                      >
                        {c.direction === "INFLOW" ? "+" : "-"}
                        {formatMoney(c.amountMinor, currency)}
                      </td>
                    </tr>
                  ))}
                  {scopedCash.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-brand-muted">
                        No cash transactions in this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === "EXPENSES_DEBT" && (
        <>
          {!caps.featureStarterReports ? (
            <LockBanner
              tierLabel="Starter Plan & Higher"
              title="Expense Category Breakdown & Debt Aging Locked"
              description="See exactly where money is leaking by expense category (Rent, Fuel, Salaries, Utilities) and spot 30/60+ day overdue customer debts."
            />
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {/* Expense Breakdown */}
              <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                <div className="flex items-center justify-between pb-3">
                  <h2 className="font-display text-base font-bold">
                    Expense Breakdown ({expenseBreakdown.length} categories)
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      if (!consumeExportQuota()) return;
                      exportExcelXlsx({
                        fileNamePrefix: "IBKHA_Expense_Categories",
                        sheetTitle: "Expense Breakdown",
                        businessName: activeBusiness?.name || "IBKHABUDGET",
                        subtitle: `Period: ${period} • ${branchScopeLabel}`,
                        headers: ["Category", "Entries", "Share (%)", `Amount (${currency})`],
                        rows: expenseBreakdown.map((r) => [
                          r.category,
                          String(r.count),
                          String(r.sharePercent),
                          (r.amountMinor / 100).toFixed(2)
                        ]),
                        numericColumns: [1, 2, 3]
                      });
                    }}
                    className="rounded-lg border border-brand-border px-2.5 py-1 text-xs font-semibold dark:border-brand-darkBorder"
                  >
                    Export .xlsx
                  </button>
                </div>
                <div className="space-y-3 text-xs">
                  {expenseBreakdown.map((row) => (
                    <div key={row.category}>
                      <div className="flex items-center justify-between font-semibold">
                        <span>
                          {row.category}{" "}
                          <span className="text-brand-muted">({row.count})</span>
                        </span>
                        <span className="font-mono">
                          {formatMoney(row.amountMinor, currency)} ({row.sharePercent}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-brand-bg dark:bg-brand-darkBg">
                        <div
                          className="h-full rounded-full bg-red-500"
                          style={{ width: `${Math.max(row.sharePercent, 3)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  {expenseBreakdown.length === 0 && (
                    <p className="py-6 text-center text-brand-muted">
                      No expenses recorded in this period.
                    </p>
                  )}
                </div>
              </div>

              {/* Customer Debt Aging */}
              <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                <div className="flex items-center justify-between pb-3">
                  <h2 className="font-display text-base font-bold">Customer Debt Aging Schedule</h2>
                  <button
                    type="button"
                    onClick={() => {
                      if (!consumeExportQuota()) return;
                      exportTablePdf({
                        business: activeBusiness,
                        title: "Customer Debt Aging Report",
                        subtitle: `Total Outstanding: ${formatMoney(debtAging.totalOutstandingMinor, currency)}`,
                        headers: ["Customer", "Days Overdue", "Balance Owed"],
                        rows: debtAging.overdueAccounts.map((a) => [
                          a.customerName,
                          `${a.daysOverdue}d`,
                          formatMoney(a.outstandingMinor, currency)
                        ]),
                        rightAlignedColumns: [1, 2]
                      });
                    }}
                    className="rounded-lg border border-brand-border px-2.5 py-1 text-xs font-semibold dark:border-brand-darkBorder"
                  >
                    Aging PDF
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  {debtAging.buckets.map((b) => (
                    <div
                      key={b.label}
                      className="rounded-xl border border-brand-border bg-brand-bg p-3 dark:border-brand-darkBorder dark:bg-brand-darkBg"
                    >
                      <p className="text-[11px] text-brand-muted">{b.label}</p>
                      <p className="mt-1 font-mono text-sm font-bold">
                        {formatMoney(b.amountMinor, currency)}
                      </p>
                      <p className="text-[10px] text-brand-muted">{b.count} account(s)</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 max-h-56 overflow-y-auto divide-y divide-brand-border text-xs dark:divide-brand-darkBorder">
                  {debtAging.overdueAccounts.slice(0, 15).map((acc) => (
                    <div key={acc.id} className="flex items-center justify-between py-2">
                      <div>
                        <p className="font-semibold">{acc.customerName}</p>
                        <p className="text-[10px] text-red-600">{acc.daysOverdue} days overdue</p>
                      </div>
                      <span className="font-mono font-bold text-red-600">
                        {formatMoney(acc.outstandingMinor, currency)}
                      </span>
                    </div>
                  ))}
                  {debtAging.overdueAccounts.length === 0 && (
                    <p className="py-4 text-center text-brand-muted">
                      No overdue customer balances!
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {tab === "DEEP_ANALYTICS" && (
        <>
          {!caps.featureDeepAnalytics ? (
            <LockBanner
              tierLabel="Professional Plan & Higher"
              title="Product Margins, Dead Stock, Staff Leaderboard & Z-Reports Locked"
              description="Upgrade to Professional to reveal highest-profit SKUs, cash tied up in slow/expiring inventory, staff reversal tracking, and Cash Shift Z-Reports."
            />
          ) : (
            <div className="space-y-5">
              {/* Product Profit Leaderboard */}
              <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                  <div>
                    <h2 className="font-display text-base font-bold">
                      Product Profit &amp; Margin Leaderboard
                    </h2>
                    <p className="text-xs text-brand-muted">
                      Ranked by net item gross profit ({period})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!consumeExportQuota()) return;
                      exportExcelXlsx({
                        fileNamePrefix: "IBKHA_Product_Profit",
                        sheetTitle: "Product Profit",
                        businessName: activeBusiness?.name || "IBKHABUDGET",
                        subtitle: `Product Margins (${period})`,
                        headers: ["Product", "Units Sold", `Revenue (${currency})`, `COGS (${currency})`, `Gross Profit (${currency})`, "Margin %"],
                        rows: productIntel.map((p) => [
                          p.productName,
                          String(p.unitsSold),
                          (p.revenueMinor / 100).toFixed(2),
                          (p.costMinor / 100).toFixed(2),
                          (p.profitMinor / 100).toFixed(2),
                          String(p.marginPercent)
                        ]),
                        numericColumns: [1, 2, 3, 4, 5]
                      });
                    }}
                    className="rounded-xl bg-brand-deep px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Export Profit .xlsx
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-brand-border bg-brand-bg uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
                      <tr>
                        <th className="px-3 py-2.5">Product</th>
                        <th className="px-3 py-2.5 text-right">Qty</th>
                        <th className="px-3 py-2.5 text-right">Revenue</th>
                        <th className="px-3 py-2.5 text-right">Gross Profit</th>
                        <th className="px-3 py-2.5 text-right">Margin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
                      {productIntel.slice(0, 20).map((p) => (
                        <tr key={p.productId}>
                          <td className="px-3 py-2.5 font-semibold">{p.productName}</td>
                          <td className="px-3 py-2.5 text-right font-mono">{p.unitsSold}</td>
                          <td className="px-3 py-2.5 text-right font-mono">
                            {formatMoney(p.revenueMinor, currency)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-brand-emerald">
                            {formatMoney(p.profitMinor, currency)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono">{p.marginPercent}%</td>
                        </tr>
                      ))}
                      {productIntel.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-brand-muted">
                            No product sales in this period.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Dead Stock & Expiring Stock Risk */}
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                  <div className="flex items-center justify-between pb-3">
                    <h2 className="flex items-center gap-2 font-display text-sm font-bold">
                      <AlertTriangle className="h-4 w-4 text-amber-600" /> Slow / Dead Stock (30d Unsold)
                    </h2>
                    <span className="font-mono text-xs font-bold text-amber-700">
                      Locked: {formatMoney(deadAndExpiring.deadStockLockedMinor, currency)}
                    </span>
                  </div>
                  <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                    {deadAndExpiring.deadStockItems.slice(0, 15).map((item) => (
                      <div
                        key={item.productId}
                        className="flex items-center justify-between rounded-xl bg-brand-bg px-3 py-2 dark:bg-brand-darkBg"
                      >
                        <span>
                          <strong>{item.name}</strong> ({item.quantity} {item.unit})
                        </span>
                        <span className="font-mono font-semibold">
                          {formatMoney(item.lockedCostMinor, currency)}
                        </span>
                      </div>
                    ))}
                    {deadAndExpiring.deadStockItems.length === 0 && (
                      <p className="py-4 text-center text-brand-muted">
                        All stocked products recorded sales within 30 days.
                      </p>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                  <div className="flex items-center justify-between pb-3">
                    <h2 className="flex items-center gap-2 font-display text-sm font-bold">
                      <AlertTriangle className="h-4 w-4 text-red-600" /> Expiring Soon (Next 30 Days)
                    </h2>
                    <span className="font-mono text-xs font-bold text-red-600">
                      At Risk: {formatMoney(deadAndExpiring.expiringRiskMinor, currency)}
                    </span>
                  </div>
                  <div className="max-h-56 space-y-2 overflow-y-auto text-xs">
                    {deadAndExpiring.expiringSoonItems.map((item) => (
                      <div
                        key={item.productId}
                        className="flex items-center justify-between rounded-xl bg-red-50 px-3 py-2 dark:bg-red-950/20"
                      >
                        <div>
                          <p className="font-semibold">{item.name}</p>
                          <p className="text-[10px] text-red-700 dark:text-red-300">
                            {item.daysLeft <= 0 ? "EXPIRED" : `${item.daysLeft}d left`} • {item.quantity} {item.unit}
                          </p>
                        </div>
                        <span className="font-mono font-bold">
                          {formatMoney(item.atRiskCostMinor, currency)}
                        </span>
                      </div>
                    ))}
                    {deadAndExpiring.expiringSoonItems.length === 0 && (
                      <p className="py-4 text-center text-brand-muted">
                        No stocked products expiring in the next 30 days.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Staff Performance & Shift Z-Reports */}
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                  <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-bold">
                    <Users className="h-4 w-4 text-brand-emerald" /> Cashier / Staff Sales Audit
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-brand-border bg-brand-bg text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
                        <tr>
                          <th className="px-2.5 py-2">Operator</th>
                          <th className="px-2.5 py-2 text-right">Sales</th>
                          <th className="px-2.5 py-2 text-right">Reversals</th>
                          <th className="px-2.5 py-2 text-right">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
                        {staffPerf.map((row) => (
                          <tr key={row.staffName}>
                            <td className="px-2.5 py-2 font-semibold">{row.staffName}</td>
                            <td className="px-2.5 py-2 text-right font-mono">{row.salesCount}</td>
                            <td className="px-2.5 py-2 text-right font-mono text-red-600">
                              {row.reversalsCount}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono font-bold text-brand-emerald">
                              {formatMoney(row.revenueMinor, currency)}
                            </td>
                          </tr>
                        ))}
                        {staffPerf.length === 0 && (
                          <tr>
                            <td colSpan={4} className="px-2.5 py-4 text-center text-brand-muted">
                              No staff sales in this period.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                  <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-bold">
                    <Wallet className="h-4 w-4 text-brand-emerald" /> Cash Shift Z-Report Archive
                  </h2>
                  <div className="max-h-60 space-y-2 overflow-y-auto text-xs">
                    {cashShifts.filter((s) => inScopeBranch(s.branchId)).map((sh) => (
                      <div
                        key={sh.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-brand-border p-3 dark:border-brand-darkBorder"
                      >
                        <div>
                          <p className="font-bold">
                            {sh.operatorName}{" "}
                            <StatusPill
                              label={sh.status}
                              tone={sh.status === "OPEN" ? "warning" : "success"}
                            />
                          </p>
                          <p className="text-[10px] text-brand-muted">
                            Opened {formatDateTime(sh.openedAt)} • Expected {formatMoney(sh.expectedCashMinor, currency)} • Variance{" "}
                            {formatMoney(sh.varianceMinor, currency)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (!consumeExportQuota()) return;
                            const bName =
                              branches.find((b) => b.id === sh.branchId)?.name ?? "Branch";
                            exportCashShiftZReportPdf({
                              business: activeBusiness,
                              branchName: bName,
                              shift: sh
                            });
                          }}
                          className="rounded-lg bg-brand-surfaceTint px-2.5 py-1.5 font-bold text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                        >
                          Z-Report PDF
                        </button>
                      </div>
                    ))}
                    {cashShifts.length === 0 && (
                      <p className="py-4 text-center text-brand-muted">
                        No cash shifts opened yet. Open a shift on the POS screen.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {tab === "EXECUTIVE" && (
        <>
          {!caps.featureBranchTransfers && !caps.featureAuditExport ? (
            <LockBanner
              tierLabel="Business Plus Plan"
              title="Multi-Branch P&L, Executive Multi-Shop Rollup & Accountant Audit Pack Locked"
              description="Upgrade to Business Plus to compare branches side-by-side, inspect consolidated profit across all your businesses, audit inter-branch stock transfers, and download 1-click multi-sheet Accountant Audit Packs."
            />
          ) : (
            <div className="space-y-5">
              {/* 1-Click Accountant Audit Pack */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-brand-deep to-[#18523D] p-5 text-white shadow-sm">
                <div>
                  <h2 className="flex items-center gap-2 font-display text-base font-bold">
                    <FileArchive className="h-4 w-4 text-emerald-300" /> 1-Click Accountant Audit Pack
                  </h2>
                  <p className="mt-0.5 text-xs text-emerald-100">
                    Downloads a multi-sheet Excel (.xlsx) workbook with Summary P&amp;L, Sales
                    Ledger, Expenses, Stock Valuation, Debt Aging &amp; Branch P&amp;L tabs.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!caps.featureAuditExport}
                  onClick={handleExportAuditPackXlsx}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-brand-deep hover:bg-emerald-50 disabled:opacity-60"
                >
                  <FileSpreadsheet className="h-4 w-4 text-brand-emerald" /> Download Full Audit Pack (.xlsx)
                </button>
              </div>

              {/* Branch Comparison */}
              <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                <h2 className="mb-3 flex items-center gap-2 font-display text-base font-bold">
                  <Building2 className="h-4 w-4 text-brand-emerald" /> Branch-by-Branch P&amp;L Comparison ({period})
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-brand-border bg-brand-bg uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
                      <tr>
                        <th className="px-3 py-2.5">Branch</th>
                        <th className="px-3 py-2.5 text-right">Sales</th>
                        <th className="px-3 py-2.5 text-right">Net Revenue</th>
                        <th className="px-3 py-2.5 text-right">Expenses</th>
                        <th className="px-3 py-2.5 text-right">Net Profit</th>
                        <th className="px-3 py-2.5 text-right">Stock Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
                      {branchComparison.map((row) => (
                        <tr key={row.branchId}>
                          <td className="px-3 py-2.5 font-bold">{row.branchName}</td>
                          <td className="px-3 py-2.5 text-right font-mono">{row.salesCount}</td>
                          <td className="px-3 py-2.5 text-right font-mono">
                            {formatMoney(row.netSalesMinor, currency)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-red-600">
                            {formatMoney(row.expensesMinor, currency)}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-bold ${
                              row.netProfitMinor >= 0 ? "text-brand-emerald" : "text-red-600"
                            }`}
                          >
                            {formatMoney(row.netProfitMinor, currency)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono">
                            {formatMoney(row.stockValueMinor, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Consolidated Multi-Shop Executive Rollup */}
              <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                <h2 className="mb-3 font-display text-base font-bold">
                  Consolidated Multi-Business Executive Rollup ({ownedBusinesses.length} owned shops)
                </h2>
                {loadingMultiShop ? (
                  <p className="text-xs text-brand-muted">Loading owned business totals...</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-brand-border bg-brand-bg uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
                        <tr>
                          <th className="px-3 py-2.5">Business</th>
                          <th className="px-3 py-2.5 text-right">Orders</th>
                          <th className="px-3 py-2.5 text-right">Revenue</th>
                          <th className="px-3 py-2.5 text-right">Expenses</th>
                          <th className="px-3 py-2.5 text-right">Net Profit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
                        {multiShopRows.map((m) => (
                          <tr key={m.businessId}>
                            <td className="px-3 py-2.5 font-bold">{m.businessName}</td>
                            <td className="px-3 py-2.5 text-right font-mono">{m.salesCount}</td>
                            <td className="px-3 py-2.5 text-right font-mono">
                              {formatMoney(m.revenueMinor, m.currencyCode)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono text-red-600">
                              {formatMoney(m.expensesMinor, m.currencyCode)}
                            </td>
                            <td
                              className={`px-3 py-2.5 text-right font-mono font-bold ${
                                m.netProfitMinor >= 0 ? "text-brand-emerald" : "text-red-600"
                              }`}
                            >
                              {formatMoney(m.netProfitMinor, m.currencyCode)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Inter-Branch Transfer Log */}
              <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
                <h2 className="mb-3 flex items-center gap-2 font-display text-base font-bold">
                  <ArrowLeftRight className="h-4 w-4 text-brand-emerald" /> Branch Stock Transfer Log ({branchTransfers.length})
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-brand-border bg-brand-bg uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2">Route</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2">Transferred By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
                      {branchTransfers.slice(0, 30).map((t) => (
                        <tr key={t.id}>
                          <td className="px-3 py-2 text-brand-muted">{formatDateTime(t.createdAt)}</td>
                          <td className="px-3 py-2 font-semibold">{t.productName}</td>
                          <td className="px-3 py-2">
                            {t.fromBranchName} → {t.toBranchName}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold">{t.quantity}</td>
                          <td className="px-3 py-2">{t.performedBy}</td>
                        </tr>
                      ))}
                      {branchTransfers.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-3 py-5 text-center text-brand-muted">
                            No inter-branch transfers recorded yet. Transfer stock from Inventory.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
