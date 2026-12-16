"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { BarChart3, FileSpreadsheet, FileText, TrendingUp } from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { isUnlimitedQuota } from "@/lib/entitlements";
import { exportExcelXlsx, exportTablePdf } from "@/lib/exports";
import { computeSummary, formatDateTime, formatMoney } from "@/lib/finance";

type PeriodFilter = "TODAY" | "7D" | "30D" | "ALL";

export default function ReportsPage() {
  const {
    activeBusiness,
    products,
    sales,
    purchases,
    supplierPayments,
    customerDebts,
    debtPayments,
    expenses,
    cashTransactions,
    returns,
    entitlements,
    monthlyExportCount,
    monthlyExportLimit,
    consumeExportQuota,
    currentRoleCode,
    hasPermission
  } = useWorkspace();

  const [period, setPeriod] = useState<PeriodFilter>("30D");
  const currency = activeBusiness?.currencyCode ?? "NGN";
  const planCode = entitlements.effectivePlanCode;
  const exportLimited = !isUnlimitedQuota(entitlements.limits.monthlyExportLimit);

  const cutoffMillis = useMemo(() => {
    const now = new Date();
    if (period === "TODAY") {
      return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    }
    if (period === "7D") return Date.now() - 7 * 86_400_000;
    if (period === "30D") return Date.now() - 30 * 86_400_000;
    return 0;
  }, [period]);

  const scopedSales = useMemo(
    () => sales.filter((s) => s.createdAt >= cutoffMillis),
    [sales, cutoffMillis]
  );
  const scopedExpenses = useMemo(
    () => expenses.filter((e) => (e.transactionDate || e.createdAt) >= cutoffMillis),
    [expenses, cutoffMillis]
  );
  const scopedCash = useMemo(
    () => cashTransactions.filter((c) => c.createdAt >= cutoffMillis),
    [cashTransactions, cutoffMillis]
  );
  const scopedReturns = useMemo(
    () => returns.filter((r) => r.createdAt >= cutoffMillis),
    [returns, cutoffMillis]
  );

  const summary = useMemo(() => {
    const validSales = scopedSales.filter((s) => s.status !== "REVERSED");
    const grossSalesMinor = validSales.reduce((a, s) => a + s.totalMinor, 0);
    const discountsMinor = validSales.reduce((a, s) => a + s.discountMinor, 0);
    const refundsMinor = scopedReturns.reduce((a, r) => a + r.totalAmountMinor, 0);
    const cogsMinor = validSales.reduce((a, s) => a + s.totalCostMinor, 0);
    const operatingExpensesMinor = scopedExpenses.reduce((a, e) => a + e.amountMinor, 0);

    const inflows = scopedCash.filter((c) => c.direction === "INFLOW");
    const cashReceivedMinor = inflows
      .filter((c) => c.paymentMethod === "CASH")
      .reduce((a, c) => a + c.amountMinor, 0);
    const transferReceivedMinor = inflows
      .filter((c) => c.paymentMethod === "TRANSFER")
      .reduce((a, c) => a + c.amountMinor, 0);
    const cardReceivedMinor = inflows
      .filter((c) => c.paymentMethod === "CARD" || c.paymentMethod === "SPLIT")
      .reduce((a, c) => a + c.amountMinor, 0);
    const cashOutflowMinor = scopedCash
      .filter((c) => c.direction === "OUTFLOW")
      .reduce((a, c) => a + c.amountMinor, 0);

    const stockValuationMinor = products
      .filter((p) => !p.archived)
      .reduce((a, p) => a + Math.max(0, p.quantity) * p.purchasePriceMinor, 0);

    const customerCreditChargesMinor = customerDebts.reduce((a, d) => a + d.originalAmountMinor, 0);
    const customerAdjustmentsMinor = customerDebts.reduce((a, d) => a + d.adjustmentsMinor, 0);
    const customerDebtPaymentsMinor = debtPayments.reduce((a, p) => a + p.amountMinor, 0);

    const supplierCreditPurchasesMinor = purchases
      .filter((p) => p.status !== "RETURNED")
      .reduce((a, p) => a + p.totalMinor, 0);
    const supplierPaymentsMinor = supplierPayments.reduce((a, p) => a + p.amountMinor, 0);

    return computeSummary({
      grossSalesMinor,
      discountsMinor,
      refundsMinor,
      cogsMinor,
      operatingExpensesMinor,
      cashReceivedMinor,
      transferReceivedMinor,
      cardReceivedMinor,
      cashOutflowMinor,
      stockValuationMinor,
      customerCreditChargesMinor,
      customerDebtPaymentsMinor,
      customerAdjustmentsMinor,
      supplierCreditPurchasesMinor,
      supplierPaymentsMinor,
      supplierAdjustmentsMinor: 0
    });
  }, [
    scopedSales,
    scopedReturns,
    scopedExpenses,
    scopedCash,
    products,
    customerDebts,
    debtPayments,
    purchases,
    supplierPayments
  ]);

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
          <h1 className="font-display text-2xl font-bold">Financial Reports & Exports</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            Profit & Loss, Stock Valuation, Cash Flow & Native Excel (.xlsx) / PDF Reports
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(["TODAY", "7D", "30D", "ALL"] as PeriodFilter[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                period === p
                  ? "bg-brand-deep text-white dark:bg-brand-emerald"
                  : "border border-brand-border bg-white text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface"
              }`}
            >
              {p === "TODAY" ? "Today" : p === "7D" ? "7 Days" : p === "30D" ? "30 Days" : "All Time"}
            </button>
          ))}
        </div>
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
            <span className="font-semibold text-brand-emerald">Unlimited PDF & Excel Exports</span>
          )}
        </div>
        {exportLimited && (
          <Link
            href="/app/billing"
            className="rounded-lg bg-brand-emerald px-3 py-1.5 text-xs font-bold text-white"
          >
            Unlock Unlimited Exports
          </Link>
        )}
      </div>

      {/* P&L Statement */}
      <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-border pb-3 dark:border-brand-darkBorder">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <TrendingUp className="h-4 w-4 text-brand-emerald" /> Profit & Loss Statement ({period})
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
                  subtitle: `Period: ${period}`,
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
              <FileText className="h-3.5 w-3.5 text-red-600" /> P&L PDF
            </button>
            <button
              type="button"
              onClick={() => {
                if (!consumeExportQuota()) return;
                exportExcelXlsx({
                  fileNamePrefix: "IBKHA_PnL",
                  sheetTitle: "Profit and Loss",
                  businessName: activeBusiness?.name || "IBKHABUDGET",
                  subtitle: `Profit & Loss (${period}) - ${currency}`,
                  headers: ["Line Item", `Amount (${currency})`],
                  rows: pnlRows.map(([label, val]) => [label, (val / 100).toFixed(2)]),
                  numericColumns: [1]
                });
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-brand-deep px-3 py-1.5 text-xs font-semibold text-white"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> P&L Excel (.xlsx)
            </button>
          </div>
        </div>

        <div className="mt-3 divide-y divide-brand-border text-sm dark:divide-brand-darkBorder">
          {pnlRows.map(([label, val]) => {
            const bold = label === "Net Sales Revenue" || label === "Gross Profit" || label === "Net Profit";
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

      {/* Cash Flow & Balance Snapshot */}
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
                  subtitle: `Cash Ledger (${period})`,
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
            <h2 className="font-display text-base font-bold">Working Capital & Valuation</h2>
            <button
              type="button"
              onClick={() => {
                if (!consumeExportQuota()) return;
                exportTablePdf({
                  business: activeBusiness,
                  title: "Stock Valuation Summary",
                  subtitle: `Active Products Valuation`,
                  headers: ["Product", "Qty", "Cost", "Total Cost Value"],
                  rows: products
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
          <h2 className="font-display text-sm font-bold">Cash Ledger Entries ({scopedCash.length})</h2>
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
    </div>
  );
}
