"use client";

import React, { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  Lock,
  Minus,
  Package,
  Plus,
  Printer,
  QrCode,
  Search,
  Share2,
  ShoppingCart,
  Trash2,
  Wallet,
  X
} from "lucide-react";
import { BusinessAvatar, ProductThumb, StatusPill } from "@/components/BrandMark";
import { useWorkspace } from "@/context/WorkspaceContext";
import {
  buildWhatsAppQuoteUrl,
  buildWhatsAppReceiptUrl,
  exportCashShiftZReportPdf,
  exportQuotePdf,
  exportSalesReceiptPdf
} from "@/lib/exports";
import { friendlyFirebaseError } from "@/lib/firebase";
import {
  computeLineTotalMinor,
  computeTaxMinor,
  formatDateTime,
  formatMoney,
  parseMajorToMinor
} from "@/lib/finance";
import { PaymentMethod, Product, QuoteLineItem, QuoteRecord, Sale, SaleItem } from "@/lib/types";
import {
  closeCashShiftRecord,
  completePosSale,
  createQuoteRecord,
  openCashShiftRecord
} from "@/lib/workspace-service";

interface CartLine {
  product: Product;
  quantity: number;
  unitPriceMinor: number;
  wholesaleMode: boolean;
}

export default function PosPage() {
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
    branches,
    businessSettings,
    products,
    categories,
    customers,
    cashTransactions,
    cashShifts,
    entitlements,
    consumeExportQuota,
    notify
  } = useWorkspace();

  const [search, setSearch] = useState("");
  const [selectedCat, setSelectedCat] = useState("ALL");
  const [mobileTab, setMobileTab] = useState<"CATALOG" | "CART">("CATALOG");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountInput, setDiscountInput] = useState("");
  const [customerId, setCustomerId] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [amountPaidInput, setAmountPaidInput] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const [completedReceipt, setCompletedReceipt] = useState<{
    sale: Sale;
    items: SaleItem[];
  } | null>(null);
  const [savedQuote, setSavedQuote] = useState<QuoteRecord | null>(null);

  // Cash Shift Modal (Professional+)
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [floatInput, setFloatInput] = useState("0");
  const [countedInput, setCountedInput] = useState("");
  const [shiftNotes, setShiftNotes] = useState("");
  const [shiftBusy, setShiftBusy] = useState(false);

  const currency = activeBusiness?.currencyCode ?? "NGN";
  const caps = entitlements.capabilities;
  const allowWholesale = (businessSettings?.enableWholesalePricing ?? true) && caps.featureWholesale;
  const allowNegative = businessSettings?.allowNegativeStock ?? false;

  const filterSingleBranch =
    branchFilterMode === "ACTIVE" && branches.length > 1 && Boolean(activeBranchId);
  const inScopeBranch = useCallback(
    (bid?: string) => !filterSingleBranch || !bid || bid === activeBranchId,
    [filterSingleBranch, activeBranchId]
  );

  const activeProducts = useMemo(
    () => products.filter((p) => !p.archived && inScopeBranch(p.branchId)),
    [products, inScopeBranch]
  );

  const activeOpenShift = useMemo(
    () =>
      cashShifts.find(
        (sh) => sh.status === "OPEN" && (!sh.branchId || sh.branchId === activeBranchId)
      ) ?? null,
    [cashShifts, activeBranchId]
  );

  const liveShiftTotals = useMemo(() => {
    if (!activeOpenShift) {
      return { cash: 0, transfer: 0, card: 0, outflows: 0, expected: 0 };
    }
    const since = activeOpenShift.openedAt;
    const txs = cashTransactions.filter(
      (c) =>
        c.createdAt >= since && (!c.branchId || c.branchId === activeOpenShift.branchId)
    );
    const inflows = txs.filter((c) => c.direction === "INFLOW");
    const cash = inflows
      .filter((c) => c.paymentMethod !== "TRANSFER" && c.paymentMethod !== "CARD" && c.paymentMethod !== "SPLIT")
      .reduce((a, c) => a + c.amountMinor, 0);
    const transfer = inflows
      .filter((c) => c.paymentMethod === "TRANSFER")
      .reduce((a, c) => a + c.amountMinor, 0);
    const card = inflows
      .filter((c) => c.paymentMethod === "CARD" || c.paymentMethod === "SPLIT")
      .reduce((a, c) => a + c.amountMinor, 0);
    const outflows = txs
      .filter((c) => c.direction === "OUTFLOW")
      .reduce((a, c) => a + c.amountMinor, 0);
    return {
      cash,
      transfer,
      card,
      outflows,
      expected: activeOpenShift.openingFloatMinor + cash - outflows
    };
  }, [activeOpenShift, cashTransactions]);

  const catNames = useMemo(
    () => ["ALL", ...Array.from(new Set([...categories.map((c) => c.name), ...activeProducts.map((p) => p.categoryName)]))],
    [categories, activeProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      const catOk = selectedCat === "ALL" || p.categoryName === selectedCat;
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [activeProducts, search, selectedCat]);

  function addToCart(product: Product) {
    if (!allowNegative && product.quantity <= 0) {
      notify(`${product.name} is out of stock.`, "error");
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.product.id === product.id);
      if (idx >= 0) {
        const nextQty = prev[idx].quantity + 1;
        if (!allowNegative && nextQty > product.quantity) {
          notify(`Only ${product.quantity} ${product.unit} available.`, "error");
          return prev;
        }
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: nextQty };
        return copy;
      }
      return [
        ...prev,
        {
          product,
          quantity: 1,
          unitPriceMinor: product.sellingPriceMinor,
          wholesaleMode: false
        }
      ];
    });
  }

  function handleBarcodeEnter(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exact = activeProducts.find(
      (p) => p.barcode.toLowerCase() === q || p.sku.toLowerCase() === q
    );
    if (exact) {
      e.preventDefault();
      addToCart(exact);
      setSearch("");
      notify(`Added ${exact.name} to cart`, "success");
    }
  }

  const subtotalMinor = cart.reduce(
    (sum, l) => sum + computeLineTotalMinor(l.unitPriceMinor, l.quantity),
    0
  );
  const totalCartUnits = useMemo(
    () => cart.reduce((sum, l) => sum + l.quantity, 0),
    [cart]
  );
  const cartQtyByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart) {
      map.set(line.product.id, line.quantity);
    }
    return map;
  }, [cart]);
  const discountMinor = Math.min(subtotalMinor, parseMajorToMinor(discountInput));
  const taxableMinor = Math.max(0, subtotalMinor - discountMinor);
  const taxRate = activeBusiness?.taxEnabled ? activeBusiness.taxRatePercent : 0;
  const taxMinor = computeTaxMinor(taxableMinor, taxRate);
  const totalMinor = taxableMinor + taxMinor;

  async function handleCheckout() {
    if (!db || !firebaseUser || !activeBusiness || !activeBranchId) return;
    if (cart.length === 0) {
      notify("Add items to the cart first.", "error");
      return;
    }

    const paidMinor =
      paymentMethod === "CREDIT"
        ? 0
        : amountPaidInput.trim() === ""
          ? totalMinor
          : parseMajorToMinor(amountPaidInput);

    const selectedCustomer = customers.find((c) => c.id === customerId);

    setBusy(true);
    try {
      const snapshotLines = [...cart];
      const sale = await completePosSale(db, {
        ownerUserId: tenantOwnerId,
        business: activeBusiness,
        branchId: activeBranchId,
        lines: snapshotLines.map((l) => ({
          product: l.product,
          quantity: l.quantity,
          unitPriceMinor: l.unitPriceMinor
        })),
        discountMinor,
        customerId: selectedCustomer?.id ?? null,
        customerName: selectedCustomer?.fullName ?? "Walk-in Customer",
        paymentMethod,
        amountPaidMinor: paidMinor,
        notes,
        cashierName: activeOperatorName,
        allowNegativeStock: allowNegative
      });

      const receiptItems: SaleItem[] = snapshotLines.map((l, idx) => ({
        id: `${sale.id}_${idx}`,
        ownerUserId: tenantOwnerId,
        businessId: activeBusiness.id,
        saleId: sale.id,
        productId: l.product.id,
        productName: l.product.name,
        quantity: l.quantity,
        unitSellingPriceMinor: l.unitPriceMinor,
        unitPurchaseCostMinor: l.product.purchasePriceMinor,
        lineTotalMinor: computeLineTotalMinor(l.unitPriceMinor, l.quantity),
        lineCostMinor: computeLineTotalMinor(l.product.purchasePriceMinor, l.quantity),
        createdAt: sale.createdAt
      }));

      setCompletedReceipt({ sale, items: receiptItems });
      setCart([]);
      setMobileTab("CATALOG");
      setDiscountInput("");
      setAmountPaidInput("");
      setNotes("");
      notify(`Sale ${sale.invoiceNumber} completed and synced!`, "success");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveQuote() {
    if (!db || !activeBusiness || !activeBranchId) return;
    if (!caps.featureQuotes) {
      notify("Proforma Quotes require Starter plan or higher.", "info");
      return;
    }
    if (cart.length === 0) {
      notify("Add items to cart before saving a quote.", "error");
      return;
    }
    const selectedCustomer = customers.find((c) => c.id === customerId);
    const items: QuoteLineItem[] = cart.map((l) => ({
      productId: l.product.id,
      productName: l.product.name,
      quantity: l.quantity,
      unitPriceMinor: l.unitPriceMinor,
      unitSellingPriceMinor: l.unitPriceMinor,
      lineTotalMinor: computeLineTotalMinor(l.unitPriceMinor, l.quantity)
    }));
    setBusy(true);
    try {
      const q = await createQuoteRecord(db, {
        ownerUserId: tenantOwnerId,
        business: activeBusiness,
        branchId: activeBranchId,
        customerId: selectedCustomer?.id ?? null,
        customerName: selectedCustomer?.fullName ?? "Walk-in Customer",
        customerPhone: selectedCustomer?.phone ?? "",
        items,
        discountMinor,
        validDays: 7,
        notes,
        createdBy: activeOperatorName
      });
      setSavedQuote(q);
      setCart([]);
      setDiscountInput("");
      setNotes("");
      notify(`Proforma Quote ${q.quoteNumber} saved.`, "success");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleShiftAction(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !activeBusiness || !activeBranchId) return;
    if (!caps.featureCashShifts) {
      notify("Cash Shift reconciliation requires Professional plan or higher.", "info");
      return;
    }
    setShiftBusy(true);
    try {
      if (!activeOpenShift) {
        await openCashShiftRecord(db, {
          ownerUserId: tenantOwnerId,
          businessId: activeBusiness.id,
          branchId: activeBranchId,
          operatorName: activeOperatorName,
          openingFloatMinor: parseMajorToMinor(floatInput),
          notes: shiftNotes
        });
        notify("Cash drawer shift opened.", "success");
        setShiftModalOpen(false);
        setFloatInput("0");
        setShiftNotes("");
      } else {
        const closed = await closeCashShiftRecord(db, {
          shift: activeOpenShift,
          cashSalesMinor: liveShiftTotals.cash,
          transferTotalMinor: liveShiftTotals.transfer,
          cardTotalMinor: liveShiftTotals.card,
          cashExpensesMinor: liveShiftTotals.outflows,
          countedCashMinor:
            countedInput.trim() === ""
              ? liveShiftTotals.expected
              : parseMajorToMinor(countedInput),
          notes: shiftNotes
        });
        notify("Shift closed & reconciled.", "success");
        setShiftModalOpen(false);
        setCountedInput("");
        setShiftNotes("");
        if (consumeExportQuota()) {
          const bName = branches.find((b) => b.id === closed.branchId)?.name ?? "Main Branch";
          exportCashShiftZReportPdf({
            business: activeBusiness,
            branchName: bName,
            shift: closed
          });
        }
      }
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setShiftBusy(false);
    }
  }

  if (!hasPermission("POS")) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        <p className="font-display text-base font-bold">Point of Sale Restricted</p>
        <p className="mt-1 text-xs">
          Your current role ({currentRoleCode}) does not include POS checkout permission.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-bold sm:text-2xl">Point of Sale (POS)</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            Tap products to ring up a sale, save proforma quotes, or reconcile cash shifts
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShiftModalOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              activeOpenShift
                ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
                : "border border-brand-border bg-white text-brand-text dark:border-brand-darkBorder dark:bg-brand-darkSurface"
            }`}
          >
            {!caps.featureCashShifts ? (
              <Lock className="h-3.5 w-3.5 text-amber-500" />
            ) : (
              <Wallet className="h-3.5 w-3.5 text-brand-emerald" />
            )}
            {activeOpenShift ? "Shift Open • Close / Z-Report" : "Open Cash Shift"}
          </button>
          <Link
            href="/app/sales"
            className="rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          >
            Sales &amp; Quotes
          </Link>
        </div>
      </div>

      {/* Mobile Catalog / Cart Switcher */}
      <div className="sticky top-[54px] z-20 grid grid-cols-2 gap-1.5 rounded-2xl border border-brand-border bg-white p-1.5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab("CATALOG")}
          className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
            mobileTab === "CATALOG"
              ? "bg-brand-deep text-white dark:bg-brand-emerald"
              : "text-brand-muted hover:bg-brand-surfaceTint dark:text-brand-darkMuted"
          }`}
        >
          <Package className="h-3.5 w-3.5" />
          Catalog ({filteredProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("CART")}
          className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
            mobileTab === "CART"
              ? "bg-brand-emerald text-white"
              : "text-brand-muted hover:bg-brand-surfaceTint dark:text-brand-darkMuted"
          }`}
        >
          <ShoppingCart className="h-3.5 w-3.5" />
          Cart ({totalCartUnits})
          {totalMinor > 0 && (
            <span className="ml-0.5 font-mono text-[11px]">
              · {formatMoney(totalMinor, currency)}
            </span>
          )}
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Catalog Side */}
        <div
          className={`min-w-0 space-y-3.5 lg:col-span-7 ${
            mobileTab === "CART" ? "hidden lg:block" : "block"
          } ${cart.length > 0 ? "pb-20 lg:pb-0" : ""}`}
        >
          <div className="flex items-center gap-2 rounded-2xl border border-brand-border bg-white p-2.5 dark:border-brand-darkBorder dark:bg-brand-darkSurface sm:p-3">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleBarcodeEnter}
                placeholder="Search name, SKU, or scan barcode..."
                className="w-full rounded-xl bg-brand-bg py-2 pl-9 pr-3 text-sm outline-none dark:bg-brand-darkBg"
              />
            </div>
            <span
              title="Barcode Scanner Ready"
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-brand-surfaceTint px-2.5 py-2 text-xs font-semibold text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight sm:px-3"
            >
              <QrCode className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Scanner Ready</span>
            </span>
          </div>

          <div className="flex max-w-full gap-1.5 overflow-x-auto pb-1">
            {catNames.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCat(cat)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  selectedCat === cat
                    ? "bg-brand-deep text-white dark:bg-brand-emerald"
                    : "border border-brand-border bg-white text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface dark:text-brand-darkMuted"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-3">
            {filteredProducts.map((p) => {
              const inCartQty = cartQtyByProduct.get(p.id) ?? 0;
              const outOfStock = !allowNegative && p.quantity <= 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addToCart(p)}
                  className={`relative flex flex-col gap-2 rounded-2xl border p-3 text-left shadow-sm transition sm:flex-row sm:items-center sm:gap-3 sm:p-3.5 ${
                    inCartQty > 0
                      ? "border-brand-emerald bg-emerald-50/50 dark:border-brand-emerald dark:bg-emerald-950/20"
                      : "border-brand-border bg-white hover:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                  } ${outOfStock ? "opacity-60" : ""}`}
                >
                  {inCartQty > 0 && (
                    <span className="absolute right-2 top-2 rounded-full bg-brand-emerald px-2 py-0.5 font-mono text-[10px] font-bold text-white shadow-sm">
                      {inCartQty}×
                    </span>
                  )}
                  <ProductThumb
                    imageUri={p.imageUri}
                    name={p.name}
                    sizeClass="h-12 w-12 sm:h-12 sm:w-12"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 pr-6 font-display text-xs font-bold leading-snug sm:pr-0 sm:text-sm">
                      {p.name}
                    </p>
                    <p className="mt-0.5 font-mono text-xs font-bold text-brand-emerald tabular-nums sm:text-sm">
                      {formatMoney(p.sellingPriceMinor, currency)}
                    </p>
                    <p
                      className={`text-[10px] sm:text-[11px] ${
                        outOfStock
                          ? "font-semibold text-red-600"
                          : "text-brand-muted dark:text-brand-darkMuted"
                      }`}
                    >
                      {outOfStock ? "Out of stock" : `Stock: ${p.quantity} ${p.unit}`}
                    </p>
                  </div>
                </button>
              );
            })}
            {filteredProducts.length === 0 && (
              <div className="col-span-full rounded-2xl border border-dashed border-brand-border p-8 text-center text-sm text-brand-muted dark:border-brand-darkBorder">
                No matching products found. Add products in Inventory to sell.
              </div>
            )}
          </div>
        </div>

        {/* Cart & Checkout Side */}
        <div
          className={`min-w-0 lg:col-span-5 ${
            mobileTab === "CATALOG" ? "hidden lg:block" : "block"
          }`}
        >
          <div className="rounded-2xl border border-brand-border bg-white p-4 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface sm:p-5 lg:sticky lg:top-20">
            <div className="flex items-center justify-between border-b border-brand-border pb-3 dark:border-brand-darkBorder">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileTab("CATALOG")}
                  className="rounded-lg border border-brand-border p-1.5 text-brand-muted hover:bg-brand-surfaceTint dark:border-brand-darkBorder lg:hidden"
                  aria-label="Back to catalog"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <h2 className="flex items-center gap-2 font-display text-base font-bold">
                  <ShoppingCart className="h-4 w-4 text-brand-emerald" /> Current Cart ({totalCartUnits})
                </h2>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs font-semibold text-red-600 hover:underline"
                >
                  Clear Cart
                </button>
              )}
            </div>

            <div className="mt-3 max-h-72 space-y-2.5 overflow-y-auto pr-1 lg:max-h-64">
              {cart.length === 0 ? (
                <div className="py-6 text-center text-xs text-brand-muted dark:text-brand-darkMuted">
                  <p>Tap a product in the catalog to start an order.</p>
                  <button
                    type="button"
                    onClick={() => setMobileTab("CATALOG")}
                    className="mt-3 inline-flex items-center gap-1 rounded-xl bg-brand-deep px-3 py-1.5 text-xs font-bold text-white lg:hidden"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Browse Products
                  </button>
                </div>
              ) : (
                cart.map((line) => (
                  <div
                    key={line.product.id}
                    className="rounded-xl border border-brand-border/80 bg-brand-bg/60 p-3 dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold">{line.product.name}</p>
                      <button
                        type="button"
                        aria-label="Remove item"
                        onClick={() =>
                          setCart((prev) => prev.filter((x) => x.product.id !== line.product.id))
                        }
                        className="text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev
                                .map((x) =>
                                  x.product.id === line.product.id
                                    ? { ...x, quantity: x.quantity - 1 }
                                    : x
                                )
                                .filter((x) => x.quantity > 0)
                            )
                          }
                          className="rounded-lg border border-brand-border p-1 dark:border-brand-darkBorder"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[28px] text-center font-mono text-xs font-bold">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => addToCart(line.product)}
                          className="rounded-lg border border-brand-border p-1 dark:border-brand-darkBorder"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        {allowWholesale && line.product.wholesalePriceMinor > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev.map((x) =>
                                  x.product.id === line.product.id
                                    ? {
                                        ...x,
                                        wholesaleMode: !x.wholesaleMode,
                                        unitPriceMinor: !x.wholesaleMode
                                          ? x.product.wholesalePriceMinor
                                          : x.product.sellingPriceMinor
                                      }
                                    : x
                                )
                              )
                            }
                            className={`ml-1 rounded-lg px-2 py-1 text-[10px] font-bold ${
                              line.wholesaleMode
                                ? "bg-brand-emerald text-white"
                                : "border border-brand-border text-brand-muted dark:border-brand-darkBorder"
                            }`}
                          >
                            {line.wholesaleMode ? "Wholesale" : "Retail"}
                          </button>
                        )}
                      </div>
                      <p className="font-mono text-sm font-bold tabular-nums">
                        {formatMoney(computeLineTotalMinor(line.unitPriceMinor, line.quantity), currency)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 space-y-3 border-t border-brand-border pt-4 text-sm dark:border-brand-darkBorder">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold">Customer</label>
                  <select
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-2.5 py-2 text-xs outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  >
                    <option value="">Walk-in Customer</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold">Discount ({currency})</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-2.5 py-2 text-xs outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold">Payment Method</label>
                <div className="flex flex-wrap gap-1.5">
                  {(["CASH", "TRANSFER", "CARD", "CREDIT", "SPLIT"] as PaymentMethod[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                        paymentMethod === m
                          ? "bg-brand-deep text-white dark:bg-brand-emerald"
                          : "border border-brand-border text-brand-muted dark:border-brand-darkBorder"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {paymentMethod !== "CREDIT" && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold">
                    Amount Paid (leave blank for full {formatMoney(totalMinor, currency)})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={amountPaidInput}
                    onChange={(e) => setAmountPaidInput(e.target.value)}
                    placeholder={String(totalMinor / 100)}
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-xs outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
              )}

              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Receipt notes (optional)"
                className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-xs outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
              />

              <div className="space-y-1 rounded-xl bg-brand-bg p-3 text-xs dark:bg-brand-darkBg">
                <div className="flex justify-between">
                  <span className="text-brand-muted">Subtotal</span>
                  <span className="font-mono">{formatMoney(subtotalMinor, currency)}</span>
                </div>
                {discountMinor > 0 && (
                  <div className="flex justify-between text-amber-600">
                    <span>Discount</span>
                    <span className="font-mono">-{formatMoney(discountMinor, currency)}</span>
                  </div>
                )}
                {taxMinor > 0 && (
                  <div className="flex justify-between">
                    <span className="text-brand-muted">Tax / VAT ({taxRate}%)</span>
                    <span className="font-mono">{formatMoney(taxMinor, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-brand-border pt-1.5 text-sm font-bold dark:border-brand-darkBorder">
                  <span>Grand Total</span>
                  <span className="font-mono text-brand-emerald">
                    {formatMoney(totalMinor, currency)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={busy || cart.length === 0}
                onClick={handleCheckout}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-emerald px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Complete Sale & Generate Receipt
              </button>

              <button
                type="button"
                disabled={busy || cart.length === 0}
                onClick={handleSaveQuote}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-brand-border bg-brand-bg py-2.5 text-xs font-bold text-brand-deep hover:bg-brand-surfaceTint disabled:opacity-50 dark:border-brand-darkBorder dark:bg-brand-darkBg dark:text-brand-emeraldLight"
              >
                {!caps.featureQuotes ? (
                  <Lock className="h-3.5 w-3.5 text-amber-500" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                {caps.featureQuotes ? "Save as Proforma Quote (No Stock Deducted)" : "Proforma Quote (Starter+)"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Mobile Checkout Summary Bar */}
      {mobileTab === "CATALOG" && cart.length > 0 && !completedReceipt && (
        <div className="no-print fixed bottom-[58px] left-3 right-3 z-20 flex items-center justify-between gap-3 rounded-2xl border border-brand-emerald/40 bg-brand-deep px-4 py-3 text-white shadow-xl lg:hidden">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-emerald-200">
              {totalCartUnits} item{totalCartUnits === 1 ? "" : "s"} in cart
            </p>
            <p className="font-mono text-base font-bold tabular-nums">
              {formatMoney(totalMinor, currency)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMobileTab("CART")}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-emerald px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-500"
          >
            View Cart & Pay <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Branded Digital Receipt Modal */}
      {completedReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 text-brand-text shadow-2xl dark:bg-brand-darkSurface dark:text-brand-darkText">
            <div className="no-print flex items-center justify-between pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-emerald">
                Official Digital Receipt
              </span>
              <button
                type="button"
                onClick={() => setCompletedReceipt(null)}
                className="rounded-lg p-1 text-brand-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-brand-border p-4 dark:border-brand-darkBorder">
              <div className="flex items-center gap-3 border-b border-brand-border pb-3 dark:border-brand-darkBorder">
                <BusinessAvatar
                  logoUri={activeBusiness?.logoUri}
                  name={activeBusiness?.name || "IB"}
                  sizeClass="h-12 w-12"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-base font-bold">{activeBusiness?.name}</p>
                  {activeBusiness?.phone && (
                    <p className="text-xs text-brand-muted">{activeBusiness.phone}</p>
                  )}
                  {activeBusiness?.address && (
                    <p className="text-xs text-brand-muted">{activeBusiness.address}</p>
                  )}
                </div>
                <StatusPill label={completedReceipt.sale.status} tone="success" />
              </div>

              <div className="mt-3 space-y-1 text-xs text-brand-muted dark:text-brand-darkMuted">
                <div className="flex justify-between">
                  <span>Invoice:</span>
                  <span className="font-mono font-bold text-brand-text dark:text-white">
                    #{completedReceipt.sale.invoiceNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Date:</span>
                  <span>{formatDateTime(completedReceipt.sale.createdAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Customer:</span>
                  <span>{completedReceipt.sale.customerName}</span>
                </div>
              </div>

              <div className="mt-3 border-y border-brand-border py-2.5 dark:border-brand-darkBorder">
                {completedReceipt.items.map((it) => (
                  <div key={it.id} className="flex justify-between py-1 text-xs">
                    <span>
                      {it.productName} × {it.quantity}
                    </span>
                    <span className="font-mono font-semibold">
                      {formatMoney(it.lineTotalMinor, currency)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-3 space-y-1 text-xs">
                <div className="flex justify-between font-bold text-sm">
                  <span>Total</span>
                  <span className="font-mono text-brand-emerald">
                    {formatMoney(completedReceipt.sale.totalMinor, currency)}
                  </span>
                </div>
                <div className="flex justify-between text-brand-muted">
                  <span>Paid ({completedReceipt.sale.paymentMethod})</span>
                  <span className="font-mono">
                    {formatMoney(completedReceipt.sale.amountPaidMinor, currency)}
                  </span>
                </div>
                {completedReceipt.sale.balanceDueMinor > 0 && (
                  <div className="flex justify-between font-semibold text-red-600">
                    <span>Balance Due</span>
                    <span className="font-mono">
                      {formatMoney(completedReceipt.sale.balanceDueMinor, currency)}
                    </span>
                  </div>
                )}
              </div>

              <p className="mt-4 text-center text-xs italic text-brand-muted">
                {businessSettings?.receiptFooter || "Thank you for your patronage!"}
              </p>
            </div>

            <div className="no-print mt-4 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-brand-border py-2.5 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder"
              >
                <Printer className="h-3.5 w-3.5" /> Print
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!consumeExportQuota()) return;
                  exportSalesReceiptPdf({
                    business: activeBusiness,
                    sale: completedReceipt.sale,
                    items: completedReceipt.items,
                    receiptFooter:
                      businessSettings?.receiptFooter || "Thank you for your patronage!"
                  });
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-brand-deep py-2.5 text-xs font-semibold text-white"
              >
                PDF
              </button>
              <a
                href={buildWhatsAppReceiptUrl({
                  business: activeBusiness,
                  sale: completedReceipt.sale,
                  items: completedReceipt.items,
                  receiptFooter:
                    businessSettings?.receiptFooter || "Thank you for your patronage!"
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-xl bg-brand-emerald py-2.5 text-xs font-semibold text-white"
              >
                <Share2 className="h-3.5 w-3.5" /> WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Proforma Quote Saved Modal */}
      {savedQuote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface">
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-base font-bold text-brand-emerald">
                Proforma Quote #{savedQuote.quoteNumber}
              </h2>
              <button type="button" onClick={() => setSavedQuote(null)} aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-brand-muted">
              Customer: <strong>{savedQuote.customerName}</strong> • Total{" "}
              <strong className="font-mono">{formatMoney(savedQuote.totalMinor, currency)}</strong>
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!consumeExportQuota()) return;
                  exportQuotePdf({
                    business: activeBusiness,
                    quote: savedQuote,
                    receiptFooter: businessSettings?.receiptFooter || "Valid for 7 days."
                  });
                }}
                className="rounded-xl bg-brand-deep py-2.5 text-xs font-bold text-white"
              >
                Download Proforma PDF
              </button>
              <a
                href={buildWhatsAppQuoteUrl({
                  business: activeBusiness,
                  quote: savedQuote,
                  receiptFooter: businessSettings?.receiptFooter || "Reply to confirm this order!"
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-xl bg-brand-emerald py-2.5 text-xs font-bold text-white"
              >
                <Share2 className="h-3.5 w-3.5" /> Share WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Cash Shift Drawer Modal (Professional+) */}
      {shiftModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleShiftAction}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                <Wallet className="h-5 w-5 text-brand-emerald" />
                {activeOpenShift ? "Close Cash Shift & Z-Report" : "Open Cash Drawer Shift"}
              </h2>
              <button type="button" onClick={() => setShiftModalOpen(false)} aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            {!caps.featureCashShifts ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                <p className="font-bold">Professional Plan Feature</p>
                <p className="mt-1">
                  Track opening cash floats, count drawer cash at close, catch over/short variances,
                  and export Z-Report PDFs on Professional or Business Plus.
                </p>
                <Link
                  href="/app/billing"
                  className="mt-3 inline-flex rounded-lg bg-brand-deep px-4 py-2 font-bold text-white"
                >
                  Upgrade to Professional
                </Link>
              </div>
            ) : activeOpenShift ? (
              <div className="space-y-3 text-xs">
                <div className="space-y-1.5 rounded-xl bg-brand-bg p-3 dark:bg-brand-darkBg">
                  <div className="flex justify-between">
                    <span className="text-brand-muted">Opening Float</span>
                    <span className="font-mono font-semibold">
                      {formatMoney(activeOpenShift.openingFloatMinor, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-brand-muted">Cash Inflows</span>
                    <span className="font-mono text-brand-emerald">
                      +{formatMoney(liveShiftTotals.cash, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-brand-muted">Transfers / Card</span>
                    <span className="font-mono">
                      {formatMoney(liveShiftTotals.transfer + liveShiftTotals.card, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-brand-muted">Cash Outflows</span>
                    <span className="font-mono text-red-600">
                      -{formatMoney(liveShiftTotals.outflows, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-brand-border pt-1.5 font-bold dark:border-brand-darkBorder">
                    <span>Expected Drawer Cash</span>
                    <span className="font-mono">
                      {formatMoney(liveShiftTotals.expected, currency)}
                    </span>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">
                    Counted Physical Cash ({currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={countedInput}
                    onChange={(e) => setCountedInput(e.target.value)}
                    placeholder={String(liveShiftTotals.expected / 100)}
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Shift Handover Notes</label>
                  <input
                    type="text"
                    value={shiftNotes}
                    onChange={(e) => setShiftNotes(e.target.value)}
                    placeholder="Optional variance explanation"
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShiftModalOpen(false)}
                    className="rounded-xl border border-brand-border px-4 py-2 font-semibold dark:border-brand-darkBorder"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={shiftBusy}
                    className="rounded-xl bg-brand-emerald px-5 py-2 font-bold text-white disabled:opacity-60"
                  >
                    {shiftBusy ? "Closing..." : "Close Shift & Print Z-Report"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-semibold">Opening Cash Float ({currency})</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={floatInput}
                    onChange={(e) => setFloatInput(e.target.value)}
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Notes</label>
                  <input
                    type="text"
                    value={shiftNotes}
                    onChange={(e) => setShiftNotes(e.target.value)}
                    placeholder="Morning shift float"
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShiftModalOpen(false)}
                    className="rounded-xl border border-brand-border px-4 py-2 font-semibold dark:border-brand-darkBorder"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={shiftBusy}
                    className="rounded-xl bg-brand-emerald px-5 py-2 font-bold text-white disabled:opacity-60"
                  >
                    {shiftBusy ? "Opening..." : "Start Shift"}
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
