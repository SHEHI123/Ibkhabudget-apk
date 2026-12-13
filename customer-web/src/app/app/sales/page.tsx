"use client";

import React, { useMemo, useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
  Search,
  Share2,
  X
} from "lucide-react";
import { BusinessAvatar, StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import {
  buildWhatsAppReceiptUrl,
  exportExcelXlsx,
  exportSalesReceiptPdf,
  exportTablePdf
} from "@/lib/exports";
import { friendlyFirebaseError } from "@/lib/firebase";
import { formatDateTime, formatMoney } from "@/lib/finance";
import { Sale } from "@/lib/types";
import { reverseSaleRecord } from "@/lib/workspace-service";

export default function SalesHistoryPage() {
  const {
    db,
    firebaseUser,
    activeOperatorName,
    hasPermission,
    activeBusiness,
    businessSettings,
    sales,
    saleItems,
    products,
    consumeExportQuota,
    notify
  } = useWorkspace();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [reversing, setReversing] = useState(false);

  const currency = activeBusiness?.currencyCode ?? "NGN";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      const statusOk = statusFilter === "ALL" || s.status === statusFilter;
      const qOk =
        !q ||
        s.invoiceNumber.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.cashierName.toLowerCase().includes(q);
      return statusOk && qOk;
    });
  }, [sales, search, statusFilter]);

  const selectedItems = useMemo(
    () => (selectedSale ? saleItems.filter((i) => i.saleId === selectedSale.id) : []),
    [selectedSale, saleItems]
  );

  async function handleReverse() {
    if (!db || !selectedSale || !firebaseUser) return;
    setReversing(true);
    try {
      const prodMap = new Map(products.map((p) => [p.id, p]));
      await reverseSaleRecord(db, {
        sale: selectedSale,
        items: selectedItems,
        productsById: prodMap,
        reason: reverseReason,
        authorizedBy: activeOperatorName
      });
      notify(`Invoice ${selectedSale.invoiceNumber} reversed and stock restored.`, "success");
      setReverseReason("");
      setSelectedSale(null);
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setReversing(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Sales History & Receipts</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            {filtered.length} invoice(s) • Total{" "}
            {formatMoney(
              filtered
                .filter((s) => s.status !== "REVERSED")
                .reduce((a, s) => a + s.totalMinor, 0),
              currency
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              if (!consumeExportQuota()) return;
              exportTablePdf({
                business: activeBusiness,
                title: "Sales Register",
                subtitle: `Filter: ${statusFilter} • ${filtered.length} invoices`,
                headers: ["Date", "Invoice", "Customer", "Method", "Status", "Total"],
                rows: filtered.map((s) => [
                  formatDateTime(s.createdAt),
                  s.invoiceNumber,
                  s.customerName,
                  s.paymentMethod,
                  s.status,
                  formatMoney(s.totalMinor, currency)
                ]),
                rightAlignedColumns: [5]
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3.5 py-2 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          >
            <FileText className="h-3.5 w-3.5 text-red-600" /> Export PDF
          </button>
          <button
            type="button"
            onClick={() => {
              if (!consumeExportQuota()) return;
              exportExcelXlsx({
                fileNamePrefix: "IBKHA_Sales",
                sheetTitle: "Sales",
                businessName: activeBusiness?.name || "IBKHABUDGET",
                subtitle: `Sales Register (${currency})`,
                headers: [
                  "Date",
                  "Invoice",
                  "Customer",
                  "Method",
                  "Status",
                  `Total (${currency})`,
                  `Paid (${currency})`,
                  `Balance (${currency})`
                ],
                rows: filtered.map((s) => [
                  formatDateTime(s.createdAt),
                  s.invoiceNumber,
                  s.customerName,
                  s.paymentMethod,
                  s.status,
                  (s.totalMinor / 100).toFixed(2),
                  (s.amountPaidMinor / 100).toFixed(2),
                  (s.balanceDueMinor / 100).toFixed(2)
                ]),
                numericColumns: [5, 6, 7]
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-deep px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-deepHover"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel (.xlsx)
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice, customer, cashier..."
            className="w-full rounded-xl border border-brand-border bg-white py-2.5 pl-9 pr-3 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          />
        </div>
        <div className="flex gap-1.5">
          {["ALL", "COMPLETED", "PARTIAL", "CREDIT", "REVERSED"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                statusFilter === st
                  ? "bg-brand-deep text-white dark:bg-brand-emerald"
                  : "border border-brand-border bg-white text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-brand-border bg-brand-bg text-xs uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg dark:text-brand-darkMuted">
              <tr>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-brand-bg/60 dark:hover:bg-brand-darkBg/50">
                  <td className="px-4 py-3 font-mono text-xs font-bold">{s.invoiceNumber}</td>
                  <td className="px-4 py-3 text-xs text-brand-muted">
                    {formatDateTime(s.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-medium">{s.customerName}</td>
                  <td className="px-4 py-3 text-xs">{s.paymentMethod}</td>
                  <td className="px-4 py-3">
                    <StatusPill
                      label={s.status}
                      tone={
                        s.status === "COMPLETED"
                          ? "success"
                          : s.status === "REVERSED"
                            ? "danger"
                            : "warning"
                      }
                    />
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                    {formatMoney(s.totalMinor, currency)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedSale(s)}
                      className="rounded-lg bg-brand-surfaceTint px-3 py-1.5 text-xs font-semibold text-brand-deep hover:bg-brand-emeraldContainer dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                    >
                      Receipt / Details
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-brand-muted">
                    No matching sales invoices found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface">
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-lg font-bold">
                Invoice #{selectedSale.invoiceNumber}
              </h2>
              <button type="button" onClick={() => setSelectedSale(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-brand-border p-4 dark:border-brand-darkBorder">
              <div className="flex items-center gap-3 border-b border-brand-border pb-3 dark:border-brand-darkBorder">
                <BusinessAvatar
                  logoUri={activeBusiness?.logoUri}
                  name={activeBusiness?.name || "IB"}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-sm font-bold">{activeBusiness?.name}</p>
                  <p className="text-xs text-brand-muted">
                    {activeBusiness?.phone} • {activeBusiness?.address}
                  </p>
                </div>
                <StatusPill label={selectedSale.status} tone={selectedSale.status === "REVERSED" ? "danger" : "success"} />
              </div>

              <div className="mt-3 space-y-1.5 text-xs">
                {selectedItems.map((it) => (
                  <div key={it.id} className="flex justify-between">
                    <span>
                      {it.productName} × {it.quantity}
                    </span>
                    <span className="font-mono font-semibold">
                      {formatMoney(it.lineTotalMinor, currency)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-3 border-t border-brand-border pt-2.5 text-xs space-y-1 dark:border-brand-darkBorder">
                <div className="flex justify-between font-bold text-sm">
                  <span>Total</span>
                  <span className="font-mono text-brand-emerald">
                    {formatMoney(selectedSale.totalMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between text-brand-muted">
                  <span>Paid</span>
                  <span className="font-mono">
                    {formatMoney(selectedSale.amountPaidMinor, currency)}
                  </span>
                </div>
                {selectedSale.balanceDueMinor > 0 && (
                  <div className="flex justify-between text-red-600 font-semibold">
                    <span>Balance Due</span>
                    <span className="font-mono">
                      {formatMoney(selectedSale.balanceDueMinor, currency)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center justify-center gap-1 rounded-xl border border-brand-border py-2 text-xs font-semibold dark:border-brand-darkBorder"
              >
                <Printer className="h-3.5 w-3.5" /> Print
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!consumeExportQuota()) return;
                  exportSalesReceiptPdf({
                    business: activeBusiness,
                    sale: selectedSale,
                    items: selectedItems,
                    receiptFooter:
                      businessSettings?.receiptFooter || "Thank you for your patronage!"
                  });
                }}
                className="rounded-xl bg-brand-deep py-2 text-xs font-semibold text-white"
              >
                Download PDF
              </button>
              <a
                href={buildWhatsAppReceiptUrl({
                  business: activeBusiness,
                  sale: selectedSale,
                  items: selectedItems,
                  receiptFooter:
                    businessSettings?.receiptFooter || "Thank you for your patronage!"
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1 rounded-xl bg-brand-emerald py-2 text-xs font-semibold text-white"
              >
                <Share2 className="h-3.5 w-3.5" /> WhatsApp
              </a>
            </div>

            {selectedSale.status !== "REVERSED" && hasPermission("REVERSE_SALE") && (
              <div className="mt-5 border-t border-brand-border pt-4 dark:border-brand-darkBorder">
                <p className="text-xs font-bold text-red-600">Reverse / Refund Sale</p>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={reverseReason}
                    onChange={(e) => setReverseReason(e.target.value)}
                    placeholder="Reason for reversal..."
                    className="flex-1 rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-xs outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                  <button
                    type="button"
                    disabled={reversing}
                    onClick={handleReverse}
                    className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reverse
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
