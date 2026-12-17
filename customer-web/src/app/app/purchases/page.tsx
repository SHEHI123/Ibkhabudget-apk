"use client";

import React, { useMemo, useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  Lock,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  X
} from "lucide-react";
import { StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import { exportExcelXlsx, exportTablePdf } from "@/lib/exports";
import { friendlyFirebaseError } from "@/lib/firebase";
import {
  computeLineTotalMinor,
  formatDateTime,
  formatMoney,
  minorToEditableString,
  parseMajorToMinor
} from "@/lib/finance";
import { createPurchaseOrder } from "@/lib/ledger-service";
import { Product, Purchase } from "@/lib/types";

interface PoDraftLine {
  product: Product;
  quantity: number;
  unitPurchasePriceMinor: number;
}

export default function PurchasesPage() {
  const {
    db,
    firebaseUser,
    tenantOwnerId,
    activeOperatorName,
    currentRoleCode,
    hasPermission,
    activeBusiness,
    activeBranchId,
    branchFilterMode,
    purchases,
    purchaseItems,
    suppliers,
    products,
    entitlements,
    consumeExportQuota,
    notify
  } = useWorkspace();

  const currency = activeBusiness?.currencyCode ?? "NGN";
  const caps = entitlements.capabilities;
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedPurchase, setSelectedPurchase] = useState<Purchase | null>(null);

  // Create PO Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [supplierId, setSupplierId] = useState("");
  const [supplierFallbackName, setSupplierFallbackName] = useState("");
  const [selectedProdId, setSelectedProdId] = useState("");
  const [lines, setLines] = useState<PoDraftLine[]>([]);
  const [payMethod, setPayMethod] = useState("CASH");
  const [paidInput, setPaidInput] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const activeProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          !p.archived &&
          (branchFilterMode === "ALL" || !activeBranchId || !p.branchId || p.branchId === activeBranchId)
      ),
    [products, branchFilterMode, activeBranchId]
  );

  const lowStockProducts = useMemo(
    () => activeProducts.filter((p) => p.quantity <= p.minStockLevel),
    [activeProducts]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((p) => {
      if (
        branchFilterMode === "ACTIVE" &&
        activeBranchId &&
        p.branchId &&
        p.branchId !== activeBranchId
      ) {
        return false;
      }
      if (statusFilter !== "ALL" && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.invoiceNumber.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        p.recordedBy.toLowerCase().includes(q)
      );
    });
  }, [purchases, branchFilterMode, activeBranchId, search, statusFilter]);

  const selectedItems = useMemo(
    () =>
      selectedPurchase ? purchaseItems.filter((i) => i.purchaseId === selectedPurchase.id) : [],
    [selectedPurchase, purchaseItems]
  );

  const draftTotalMinor = useMemo(
    () =>
      lines.reduce(
        (acc, l) => acc + computeLineTotalMinor(l.unitPurchasePriceMinor, l.quantity),
        0
      ),
    [lines]
  );

  function addLineProduct() {
    const prod = activeProducts.find((p) => p.id === selectedProdId);
    if (!prod) return;
    setLines((prev) => {
      const existing = prev.find((l) => l.product.id === prod.id);
      if (existing) {
        return prev.map((l) =>
          l.product.id === prod.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        { product: prod, quantity: 1, unitPurchasePriceMinor: prod.purchasePriceMinor }
      ];
    });
  }

  function handleAutoReorder() {
    if (!caps.featureAutoReorder) {
      notify(
        "1-Click Low-Stock Auto-Reorder requires Professional plan or higher. Upgrade in Plans & Billing.",
        "info"
      );
      return;
    }
    if (lowStockProducts.length === 0) {
      notify("All active products are healthy above minimum stock thresholds.", "success");
      return;
    }
    setLines(
      lowStockProducts.map((p) => ({
        product: p,
        quantity: Math.max(1, p.minStockLevel * 2 - Math.max(0, p.quantity)),
        unitPurchasePriceMinor: p.purchasePriceMinor
      }))
    );
    setSelectedProdId(activeProducts[0]?.id ?? "");
    setNotes("Auto low-stock replenishment");
    setCreateOpen(true);
    notify(
      `Pre-filled ${lowStockProducts.length} low-stock item(s) for restock.`,
      "info"
    );
  }

  async function handleSavePo(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser || !activeBusiness) return;
    setSaving(true);
    try {
      const sup = suppliers.find((s) => s.id === supplierId) ?? null;
      const paidMinor =
        paidInput.trim() === "" ? draftTotalMinor : parseMajorToMinor(paidInput);
      await createPurchaseOrder(db, {
        ownerUserId: tenantOwnerId,
        businessId: activeBusiness.id,
        branchId: activeBranchId,
        supplier: sup,
        supplierName: sup?.name || supplierFallbackName || "General Supplier",
        lines,
        amountPaidMinor: paidMinor,
        paymentMethod: payMethod,
        notes,
        recordedBy: activeOperatorName,
        currencyCode: currency
      });
      notify("Purchase order recorded and stock replenished.", "success");
      setCreateOpen(false);
      setLines([]);
      setPaidInput("");
      setNotes("");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSaving(false);
    }
  }

  if (!hasPermission("PURCHASES")) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        <p className="font-display text-base font-bold">Purchases &amp; Restocking Restricted</p>
        <p className="mt-1 text-xs">
          Your current role ({currentRoleCode}) does not include purchase order access.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Purchases &amp; Stock Restocking</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            {filtered.length} purchase order(s) • Total{" "}
            {formatMoney(
              filtered.reduce((a, p) => a + p.totalMinor, 0),
              currency
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              if (!consumeExportQuota()) return;
              exportTablePdf({
                business: activeBusiness,
                title: "Purchases Register",
                subtitle: `${filtered.length} purchase orders`,
                headers: ["Date", "PO #", "Supplier", "Status", "Total", "Balance"],
                rows: filtered.map((p) => [
                  formatDateTime(p.createdAt),
                  p.invoiceNumber,
                  p.supplierName,
                  p.status,
                  formatMoney(p.totalMinor, currency),
                  formatMoney(p.balanceDueMinor, currency)
                ]),
                rightAlignedColumns: [4, 5]
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-semibold dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          >
            <FileText className="h-3.5 w-3.5 text-red-600" /> PDF
          </button>
          <button
            type="button"
            onClick={() => {
              if (!consumeExportQuota()) return;
              exportExcelXlsx({
                fileNamePrefix: "IBKHA_Purchases",
                sheetTitle: "Purchases",
                businessName: activeBusiness?.name || "IBKHABUDGET",
                subtitle: `Purchases Register (${currency})`,
                headers: [
                  "Date",
                  "PO Number",
                  "Supplier",
                  "Status",
                  `Total (${currency})`,
                  `Paid (${currency})`,
                  `Balance (${currency})`
                ],
                rows: filtered.map((p) => [
                  formatDateTime(p.createdAt),
                  p.invoiceNumber,
                  p.supplierName,
                  p.status,
                  (p.totalMinor / 100).toFixed(2),
                  (p.amountPaidMinor / 100).toFixed(2),
                  (p.balanceDueMinor / 100).toFixed(2)
                ]),
                numericColumns: [4, 5, 6]
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-semibold dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-brand-emerald" /> Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handleAutoReorder}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
              caps.featureAutoReorder
                ? "border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
                : "border-brand-border bg-white text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface"
            }`}
          >
            {caps.featureAutoReorder ? (
              <Sparkles className="h-3.5 w-3.5 text-amber-600" />
            ) : (
              <Lock className="h-3.5 w-3.5 text-amber-500" />
            )}
            Auto-Reorder Low Stock ({lowStockProducts.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedProdId(activeProducts[0]?.id ?? "");
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-emerald px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" /> Record Purchase
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PO number, supplier..."
            className="w-full rounded-xl border border-brand-border bg-white py-2.5 pl-9 pr-3 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          />
        </div>
        <div className="flex gap-1.5">
          {["ALL", "CONFIRMED", "PARTIAL", "CREDIT"].map((st) => (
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
            <thead className="border-b border-brand-border bg-brand-bg text-xs uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
              <tr>
                <th className="px-4 py-3">PO Number</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs font-bold">{p.invoiceNumber}</td>
                  <td className="px-4 py-3 text-xs text-brand-muted">
                    {formatDateTime(p.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-medium">{p.supplierName}</td>
                  <td className="px-4 py-3">
                    <StatusPill
                      label={p.status}
                      tone={p.status === "CONFIRMED" ? "success" : "warning"}
                    />
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold">
                    {formatMoney(p.totalMinor, currency)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs text-red-600">
                    {formatMoney(p.balanceDueMinor, currency)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedPurchase(p)}
                      className="rounded-lg bg-brand-surfaceTint px-3 py-1.5 text-xs font-semibold text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                    >
                      View Items
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-brand-muted">
                    No purchase orders recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Purchase Detail Modal */}
      {selectedPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface">
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-lg font-bold">
                PO #{selectedPurchase.invoiceNumber}
              </h2>
              <button type="button" onClick={() => setSelectedPurchase(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-brand-muted">
              Supplier: <strong>{selectedPurchase.supplierName}</strong> •{" "}
              {formatDateTime(selectedPurchase.createdAt)}
            </p>
            <div className="mt-4 divide-y divide-brand-border rounded-xl border border-brand-border p-3 text-xs dark:divide-brand-darkBorder dark:border-brand-darkBorder">
              {selectedItems.map((it) => (
                <div key={it.id} className="flex justify-between py-2">
                  <span>
                    {it.productName} × {it.quantity}
                  </span>
                  <span className="font-mono font-semibold">
                    {formatMoney(it.lineTotalMinor, currency)}
                  </span>
                </div>
              ))}
              {selectedItems.length === 0 && (
                <p className="py-2 text-brand-muted">No item lines synced for this PO.</p>
              )}
            </div>
            <div className="mt-4 space-y-1 text-xs">
              <div className="flex justify-between font-bold text-sm">
                <span>Total</span>
                <span className="font-mono">{formatMoney(selectedPurchase.totalMinor, currency)}</span>
              </div>
              <div className="flex justify-between text-brand-muted">
                <span>Amount Paid</span>
                <span className="font-mono">
                  {formatMoney(selectedPurchase.amountPaidMinor, currency)}
                </span>
              </div>
              <div className="flex justify-between text-red-600 font-semibold">
                <span>Balance Due</span>
                <span className="font-mono">
                  {formatMoney(selectedPurchase.balanceDueMinor, currency)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Purchase Order Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSavePo}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                <ShoppingBag className="h-5 w-5 text-brand-emerald" /> New Purchase Order
              </h2>
              <button type="button" onClick={() => setCreateOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Supplier</label>
                <select
                  value={supplierId}
                  onChange={(e) => setSupplierId(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                >
                  <option value="">Other / Walk-in Supplier</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              {!supplierId && (
                <div>
                  <label className="mb-1 block text-xs font-semibold">Supplier Name</label>
                  <input
                    type="text"
                    value={supplierFallbackName}
                    onChange={(e) => setSupplierFallbackName(e.target.value)}
                    placeholder="Supplier name"
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
              )}
            </div>

            <div className="mt-4 flex gap-2">
              <select
                aria-label="Select product to purchase"
                value={selectedProdId}
                onChange={(e) => setSelectedProdId(e.target.value)}
                className="flex-1 rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              >
                {activeProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Stock: {p.quantity})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={addLineProduct}
                className="rounded-xl bg-brand-deep px-4 py-2 text-xs font-bold text-white"
              >
                + Add Line
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {lines.map((line, idx) => (
                <div
                  key={line.product.id}
                  className="grid items-center gap-2 rounded-xl border border-brand-border p-2.5 text-xs sm:grid-cols-[1fr_80px_110px_32px] dark:border-brand-darkBorder"
                >
                  <span className="font-semibold">{line.product.name}</span>
                  <input
                    type="number"
                    min="1"
                    value={line.quantity}
                    onChange={(e) => {
                      const q = Math.max(1, Number(e.target.value) || 1);
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, quantity: q } : l))
                      );
                    }}
                    className="rounded-lg border border-brand-border bg-brand-bg px-2 py-1 text-right outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={minorToEditableString(line.unitPurchasePriceMinor)}
                    onChange={(e) => {
                      const m = parseMajorToMinor(e.target.value);
                      setLines((prev) =>
                        prev.map((l, i) =>
                          i === idx ? { ...l, unitPurchasePriceMinor: m } : l
                        )
                      );
                    }}
                    className="rounded-lg border border-brand-border bg-brand-bg px-2 py-1 text-right outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Payment Method</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                >
                  <option value="CASH">Cash</option>
                  <option value="TRANSFER">Bank Transfer</option>
                  <option value="CARD">Card</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  Amount Paid ({currency}) — Total {formatMoney(draftTotalMinor, currency)}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={paidInput}
                  onChange={(e) => setPaidInput(e.target.value)}
                  placeholder="Leave blank for full payment"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional invoice reference or note"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl border border-brand-border px-4 py-2 text-xs font-semibold dark:border-brand-darkBorder"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || lines.length === 0}
                className="rounded-xl bg-brand-emerald px-5 py-2 text-xs font-bold text-white disabled:opacity-60"
              >
                {saving ? "Saving..." : "Confirm Restock"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
