"use client";

import React, { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  ClipboardCheck,
  Edit3,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  History,
  LayoutGrid,
  List,
  Lock,
  PackagePlus,
  Search,
  Trash2,
  Upload,
  X
} from "lucide-react";
import { ProductThumb, StatusPill } from "@/components/BrandMark";
import { ImageUploadField } from "@/components/ImageUploadField";
import { useWorkspace } from "@/context/WorkspaceContext";
import { exportExcelXlsx, exportTablePdf } from "@/lib/exports";
import { friendlyFirebaseError } from "@/lib/firebase";
import {
  formatDateOnly,
  formatDateTime,
  formatMoney,
  minorToEditableString,
  parseMajorToMinor,
  parseProductCsv
} from "@/lib/finance";
import { Product } from "@/lib/types";
import {
  adjustProductStock,
  applyBatchStockCountRecord,
  bulkImportProductsRecord,
  createCategoryRecord,
  createProductRecord,
  deleteCategoryRecord,
  transferStockBetweenBranchesRecord,
  updateProductRecord
} from "@/lib/workspace-service";

type TabMode = "PRODUCTS" | "CATEGORIES" | "MOVEMENTS";

export default function InventoryPage() {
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
    stockMovements,
    branchTransfers,
    entitlements,
    consumeExportQuota,
    notify
  } = useWorkspace();

  const currency = activeBusiness?.currencyCode ?? "NGN";
  const planCode = entitlements.effectivePlanCode;
  const maxProductsAllowed = entitlements.limits.maxProducts;
  const caps = entitlements.capabilities;

  const [tab, setTab] = useState<TabMode>("PRODUCTS");
  const [viewMode, setViewMode] = useState<"TABLE" | "GRID">("TABLE");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [showArchived, setShowArchived] = useState(false);

  // Add / Edit Product Modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodName, setProdName] = useState("");
  const [prodCat, setProdCat] = useState("General");
  const [prodSku, setProdSku] = useState("");
  const [prodBarcode, setProdBarcode] = useState("");
  const [prodImageUri, setProdImageUri] = useState("");
  const [prodCost, setProdCost] = useState("");
  const [prodPrice, setProdPrice] = useState("");
  const [prodWholesale, setProdWholesale] = useState("");
  const [prodQty, setProdQty] = useState("0");
  const [prodMinStock, setProdMinStock] = useState("5");
  const [prodUnit, setProdUnit] = useState("pcs");
  const [prodExpiry, setProdExpiry] = useState("");
  const [savingProduct, setSavingProduct] = useState(false);

  // Stock Adjustment / Transfer Modal
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [movementType, setMovementType] = useState("RESTOCK");
  const [adjustQty, setAdjustQty] = useState("");
  const [adjustDirection, setAdjustDirection] = useState<"ADD" | "REMOVE">("ADD");
  const [adjustReason, setAdjustReason] = useState("");
  const [destBranch, setDestBranch] = useState("");
  const [destBranchId, setDestBranchId] = useState("");
  const [savingAdjust, setSavingAdjust] = useState(false);

  // Bulk CSV Import Modal (Starter+)
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [importingCsv, setImportingCsv] = useState(false);

  // Category Form
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [savingCat, setSavingCat] = useState(false);

  // Quick Physical Stock Count Mode
  const [stockCountMode, setStockCountMode] = useState(false);
  const [countDrafts, setCountDrafts] = useState<Record<string, string>>({});
  const [countNote, setCountNote] = useState("Physical shelf count audit");
  const [savingBatchCount, setSavingBatchCount] = useState(false);

  const filterSingleBranch =
    branchFilterMode === "ACTIVE" && branches.length > 1 && Boolean(activeBranchId);
  const inScopeBranch = useCallback(
    (bid?: string) => !filterSingleBranch || !bid || bid === activeBranchId,
    [filterSingleBranch, activeBranchId]
  );

  // Quota always checks all non-archived products across the business
  const activeProducts = useMemo(() => products.filter((p) => !p.archived), [products]);
  const branchScopedActiveProducts = useMemo(
    () => activeProducts.filter((p) => inScopeBranch(p.branchId)),
    [activeProducts, inScopeBranch]
  );
  const lowStockCount = useMemo(
    () =>
      branchScopedActiveProducts.filter(
        (p) => p.quantity > 0 && p.quantity <= p.minStockLevel
      ).length,
    [branchScopedActiveProducts]
  );
  const outStockCount = useMemo(
    () => branchScopedActiveProducts.filter((p) => p.quantity <= 0).length,
    [branchScopedActiveProducts]
  );
  const stockValuationMinor = useMemo(
    () =>
      branchScopedActiveProducts.reduce(
        (acc, p) => acc + Math.max(0, p.quantity) * p.purchasePriceMinor,
        0
      ),
    [branchScopedActiveProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!inScopeBranch(p.branchId)) return false;
      if (Boolean(p.archived) !== showArchived) return false;
      if (categoryFilter !== "ALL" && p.categoryName !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });
  }, [products, showArchived, categoryFilter, search, inScopeBranch]);

  const parsedCsv = useMemo(() => (csvText.trim() ? parseProductCsv(csvText) : { rows: [], errors: [] }), [csvText]);

  const actorName = activeOperatorName;

  function openNewProductModal() {
    setEditingProduct(null);
    setProdName("");
    setProdCat(categories[0]?.name || "General");
    setProdSku("");
    setProdBarcode("");
    setProdImageUri("");
    setProdCost("");
    setProdPrice("");
    setProdWholesale("");
    setProdQty("0");
    setProdMinStock("5");
    setProdUnit("pcs");
    setProdExpiry("");
    setProductModalOpen(true);
  }

  function openEditProductModal(p: Product) {
    setEditingProduct(p);
    setProdName(p.name);
    setProdCat(p.categoryName || "General");
    setProdSku(p.sku);
    setProdBarcode(p.barcode);
    setProdImageUri(p.imageUri || "");
    setProdCost(minorToEditableString(p.purchasePriceMinor));
    setProdPrice(minorToEditableString(p.sellingPriceMinor));
    setProdWholesale(minorToEditableString(p.wholesalePriceMinor));
    setProdQty(String(p.quantity));
    setProdMinStock(String(p.minStockLevel));
    setProdUnit(p.unit || "pcs");
    setProdExpiry(p.expiryDate ? new Date(p.expiryDate).toISOString().slice(0, 10) : "");
    setProductModalOpen(true);
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser || !activeBusiness) return;
    setSavingProduct(true);
    try {
      const expiryMillis = prodExpiry ? new Date(prodExpiry).getTime() : null;
      const costMinor = parseMajorToMinor(prodCost);
      const priceMinor = parseMajorToMinor(prodPrice);
      const wholesaleMinor = prodWholesale ? parseMajorToMinor(prodWholesale) : priceMinor;

      if (editingProduct) {
        await updateProductRecord(db, editingProduct, {
          name: prodName,
          categoryName: prodCat,
          barcode: prodBarcode,
          imageUri: prodImageUri,
          clearImage: prodImageUri.trim().length === 0,
          purchasePriceMinor: costMinor,
          sellingPriceMinor: priceMinor,
          wholesalePriceMinor: wholesaleMinor,
          minStockLevel: Number(prodMinStock) || 0,
          unit: prodUnit,
          expiryDate: expiryMillis
        });
        notify("Product updated successfully.", "success");
      } else {
        await createProductRecord(db, {
          ownerUserId: tenantOwnerId,
          businessId: activeBusiness.id,
          branchId: activeBranchId,
          name: prodName,
          categoryName: prodCat,
          sku: prodSku,
          barcode: prodBarcode,
          imageUri: prodImageUri,
          purchasePriceMinor: costMinor,
          sellingPriceMinor: priceMinor,
          wholesalePriceMinor: wholesaleMinor,
          quantity: Number(prodQty) || 0,
          minStockLevel: Number(prodMinStock) || 0,
          unit: prodUnit,
          expiryDate: expiryMillis,
          performedBy: actorName,
          maxProductsAllowed,
          activeProductCount: activeProducts.length,
          planCode
        });
        notify("Product added to inventory.", "success");
      }
      setProductModalOpen(false);
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleToggleArchive(p: Product) {
    if (!db) return;
    try {
      await updateProductRecord(db, p, {
        name: p.name,
        categoryName: p.categoryName,
        barcode: p.barcode,
        purchasePriceMinor: p.purchasePriceMinor,
        sellingPriceMinor: p.sellingPriceMinor,
        wholesalePriceMinor: p.wholesalePriceMinor,
        minStockLevel: p.minStockLevel,
        unit: p.unit,
        expiryDate: p.expiryDate ?? null,
        archived: !p.archived
      });
      notify(p.archived ? "Product restored to active stock." : "Product archived.", "info");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    }
  }

  async function handleStockAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !adjustTarget) return;
    const rawQty = Number(adjustQty);
    if (!Number.isFinite(rawQty) || rawQty <= 0) {
      notify("Enter a positive quantity.", "error");
      return;
    }

    setSavingAdjust(true);
    try {
      if (movementType === "TRANSFER" && caps.featureBranchTransfers && branches.length > 1) {
        const targetBranchObj = branches.find((b) => b.id === destBranchId);
        if (!targetBranchObj) {
          throw new Error("Select a valid destination branch.");
        }
        const fromBranchObj = branches.find((b) => b.id === adjustTarget.branchId) ?? branches[0];
        await transferStockBetweenBranchesRecord(db, {
          sourceProduct: adjustTarget,
          allBusinessProducts: products,
          fromBranchId: fromBranchObj?.id || activeBranchId,
          fromBranchName: fromBranchObj?.name || "Main Branch",
          toBranchId: targetBranchObj.id,
          toBranchName: targetBranchObj.name,
          quantity: rawQty,
          notes: adjustReason,
          performedBy: actorName,
          allowNegativeStock: businessSettings?.allowNegativeStock ?? false
        });
        notify(`Transferred ${rawQty} ${adjustTarget.unit} to ${targetBranchObj.name}.`, "success");
      } else {
        if (movementType === "TRANSFER" && !caps.featureBranchTransfers) {
          throw new Error("Branch-to-branch stock transfers require Business Plus plan.");
        }
        const delta =
          movementType === "RESTOCK"
            ? rawQty
            : movementType === "DAMAGE" || movementType === "EXPIRED" || movementType === "TRANSFER"
              ? -rawQty
              : adjustDirection === "ADD"
                ? rawQty
                : -rawQty;

        await adjustProductStock(db, {
          product: adjustTarget,
          movementType,
          quantityDelta: delta,
          reason: adjustReason,
          performedBy: actorName,
          allowNegativeStock: businessSettings?.allowNegativeStock ?? false,
          destinationBranchName: movementType === "TRANSFER" ? destBranch : undefined
        });
        notify("Stock quantity adjusted and logged.", "success");
      }
      setAdjustTarget(null);
      setAdjustQty("");
      setAdjustReason("");
      setDestBranch("");
      setDestBranchId("");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSavingAdjust(false);
    }
  }

  async function handleBulkCsvImport(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !activeBusiness) return;
    if (!caps.featureBulkImport) {
      notify("Bulk CSV import requires Starter plan or higher.", "error");
      return;
    }
    if (parsedCsv.rows.length === 0) {
      notify("Paste or upload valid CSV rows first.", "error");
      return;
    }
    setImportingCsv(true);
    try {
      const count = await bulkImportProductsRecord(db, {
        ownerUserId: tenantOwnerId,
        businessId: activeBusiness.id,
        branchId: activeBranchId,
        rows: parsedCsv.rows,
        performedBy: actorName,
        maxProductsAllowed,
        activeProductCount: activeProducts.length,
        planCode
      });
      notify(`Imported ${count} product(s) from CSV.`, "success");
      setCsvModalOpen(false);
      setCsvText("");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setImportingCsv(false);
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !firebaseUser || !activeBusiness) return;
    setSavingCat(true);
    try {
      await createCategoryRecord(db, {
        ownerUserId: tenantOwnerId,
        businessId: activeBusiness.id,
        name: catName,
        description: catDesc
      });
      setCatName("");
      setCatDesc("");
      notify("Category created.", "success");
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSavingCat(false);
    }
  }

  const countAdjustments = useMemo(() => {
    const rows: Array<{ product: Product; countedQty: number; delta: number }> = [];
    for (const p of branchScopedActiveProducts) {
      const raw = countDrafts[p.id];
      if (raw === undefined || raw.trim() === "") continue;
      const parsed = Number(raw);
      if (!Number.isFinite(parsed) || parsed < 0) continue;
      const countedQty = Math.round(parsed * 1000) / 1000;
      const delta = Math.round((countedQty - p.quantity) * 1000) / 1000;
      if (Math.abs(delta) > 0.0001) {
        rows.push({ product: p, countedQty, delta });
      }
    }
    return rows;
  }, [branchScopedActiveProducts, countDrafts]);

  async function handleCommitBatchCount() {
    if (!db || !activeBusiness) return;
    if (countAdjustments.length === 0) {
      notify("Enter new shelf counts for at least one product first.", "info");
      return;
    }
    setSavingBatchCount(true);
    try {
      const updatedCount = await applyBatchStockCountRecord(db, {
        ownerUserId: tenantOwnerId,
        businessId: activeBusiness.id,
        items: countAdjustments.map((r) => ({ product: r.product, countedQty: r.countedQty })),
        reason: countNote,
        performedBy: actorName
      });
      notify(`Audit count saved for ${updatedCount} product(s).`, "success");
      setCountDrafts({});
      setStockCountMode(false);
    } catch (err) {
      notify(friendlyFirebaseError(err), "error");
    } finally {
      setSavingBatchCount(false);
    }
  }

  if (!hasPermission("INVENTORY")) {
    return (
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
        <p className="font-display text-base font-bold">Inventory Management Restricted</p>
        <p className="mt-1 text-xs">
          Your current role ({currentRoleCode}) does not include inventory management access.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Inventory & Stock Control</h1>
          <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
            {activeProducts.length}
            {maxProductsAllowed > 0 ? ` / ${maxProductsAllowed}` : ""} active products • Valuation{" "}
            {formatMoney(stockValuationMinor, currency)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              if (!consumeExportQuota()) return;
              exportTablePdf({
                business: activeBusiness,
                title: "Inventory Valuation Report",
                subtitle: `${filteredProducts.length} products • Valuation ${formatMoney(stockValuationMinor, currency)}`,
                headers: ["Product", "Category", "SKU", "Qty", "Cost", "Price"],
                rows: filteredProducts.map((p) => [
                  p.name,
                  p.categoryName,
                  p.sku,
                  `${p.quantity} ${p.unit}`,
                  formatMoney(p.purchasePriceMinor, currency),
                  formatMoney(p.sellingPriceMinor, currency)
                ]),
                rightAlignedColumns: [3, 4, 5]
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          >
            <FileText className="h-3.5 w-3.5 text-red-600" /> PDF
          </button>
          <button
            type="button"
            onClick={() => {
              if (!consumeExportQuota()) return;
              exportExcelXlsx({
                fileNamePrefix: "IBKHA_Inventory",
                sheetTitle: "Inventory",
                businessName: activeBusiness?.name || "IBKHABUDGET",
                subtitle: `Inventory Stock Sheet (${currency})`,
                headers: [
                  "Product",
                  "Category",
                  "SKU",
                  "Barcode",
                  "Quantity",
                  "Min Stock",
                  `Cost (${currency})`,
                  `Retail Price (${currency})`,
                  `Wholesale (${currency})`
                ],
                rows: filteredProducts.map((p) => [
                  p.name,
                  p.categoryName,
                  p.sku,
                  p.barcode,
                  String(p.quantity),
                  String(p.minStockLevel),
                  (p.purchasePriceMinor / 100).toFixed(2),
                  (p.sellingPriceMinor / 100).toFixed(2),
                  (p.wholesalePriceMinor / 100).toFixed(2)
                ]),
                numericColumns: [4, 5, 6, 7, 8]
              });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-brand-emerald" /> Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => setCsvModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          >
            {!caps.featureBulkImport ? (
              <Lock className="h-3.5 w-3.5 text-amber-500" />
            ) : (
              <Upload className="h-3.5 w-3.5 text-brand-emerald" />
            )}
            Bulk CSV Import
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("PRODUCTS");
              setShowArchived(false);
              setStockCountMode((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
              stockCountMode
                ? "border-brand-emerald bg-emerald-50 text-brand-deep dark:bg-emerald-950/40 dark:text-emerald-200"
                : "border-brand-border bg-white hover:bg-brand-surfaceTint dark:border-brand-darkBorder dark:bg-brand-darkSurface"
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5 text-brand-emerald" />
            {stockCountMode ? "Exit Stock Count" : "Quick Stock Count"}
          </button>
          <button
            type="button"
            onClick={openNewProductModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-emerald px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <PackagePlus className="h-4 w-4" /> Add Product
          </button>
        </div>
      </div>

      {maxProductsAllowed > 0 && activeProducts.length >= maxProductsAllowed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              You have reached the <strong>{maxProductsAllowed}-product limit</strong> on the{" "}
              <strong>{planCode}</strong> plan.
            </span>
          </div>
          <Link
            href="/app/billing"
            className="rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white hover:bg-amber-700"
          >
            Upgrade Plan
          </Link>
        </div>
      )}

      {/* Summary & Tabs */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-brand-border bg-white p-4 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          <p className="text-xs text-brand-muted">Active SKUs</p>
          <p className="mt-1 font-display text-xl font-bold">{branchScopedActiveProducts.length}</p>
        </div>
        <div className="rounded-2xl border border-brand-border bg-white p-4 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          <p className="text-xs text-brand-muted">Stock Cost Value</p>
          <p className="mt-1 font-display text-xl font-bold tabular-nums text-brand-emerald">
            {formatMoney(stockValuationMinor, currency)}
          </p>
        </div>
        <div className="rounded-2xl border border-brand-border bg-white p-4 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          <p className="text-xs text-brand-muted">Low Stock Alerts</p>
          <p className="mt-1 font-display text-xl font-bold text-amber-600">{lowStockCount}</p>
        </div>
        <div className="rounded-2xl border border-brand-border bg-white p-4 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
          <p className="text-xs text-brand-muted">Out of Stock</p>
          <p className="mt-1 font-display text-xl font-bold text-red-600">{outStockCount}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-border pb-3 dark:border-brand-darkBorder">
        <div className="flex gap-2">
          {(
            [
              ["PRODUCTS", "Products"],
              ["CATEGORIES", `Categories (${categories.length})`],
              ["MOVEMENTS", `Stock Movements (${stockMovements.length})`]
            ] as Array<[TabMode, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                tab === key
                  ? "bg-brand-deep text-white dark:bg-brand-emerald"
                  : "bg-white text-brand-muted border border-brand-border dark:border-brand-darkBorder dark:bg-brand-darkSurface"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "PRODUCTS" && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                showArchived
                  ? "border-brand-emerald bg-emerald-50 text-brand-deep dark:bg-emerald-950/40 dark:text-emerald-200"
                  : "border-brand-border bg-white text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkSurface"
              }`}
            >
              <Archive className="h-3.5 w-3.5" /> {showArchived ? "Viewing Archived" : "Show Archived"}
            </button>
            <div className="flex rounded-xl border border-brand-border bg-white p-0.5 dark:border-brand-darkBorder dark:bg-brand-darkSurface">
              <button
                type="button"
                aria-label="Table view"
                onClick={() => setViewMode("TABLE")}
                className={`rounded-lg p-1.5 ${
                  viewMode === "TABLE" ? "bg-brand-deep text-white" : "text-brand-muted"
                }`}
              >
                <List className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Grid view"
                onClick={() => setViewMode("GRID")}
                className={`rounded-lg p-1.5 ${
                  viewMode === "GRID" ? "bg-brand-deep text-white" : "text-brand-muted"
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {tab === "PRODUCTS" && (
        <>
          <div className="flex flex-wrap gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, SKU, barcode..."
                className="w-full rounded-xl border border-brand-border bg-white py-2.5 pl-9 pr-3 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkSurface"
              />
            </div>
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-brand-border bg-white px-3 py-2 text-xs font-semibold outline-none dark:border-brand-darkBorder dark:bg-brand-darkSurface"
            >
              <option value="ALL">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {stockCountMode ? (
            <div className="rounded-2xl border border-brand-emerald/40 bg-white p-5 shadow-sm dark:border-emerald-800/60 dark:bg-brand-darkSurface">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-border pb-4 dark:border-brand-darkBorder">
                <div>
                  <h2 className="flex items-center gap-2 font-display text-base font-bold">
                    <ClipboardCheck className="h-4 w-4 text-brand-emerald" /> Quick Physical Stock Count
                  </h2>
                  <p className="text-xs text-brand-muted dark:text-brand-darkMuted">
                    Enter actual shelf counts below. Only changed items will create audited movement records.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill
                    label={`${countAdjustments.length} item(s) changed`}
                    tone={countAdjustments.length > 0 ? "warning" : "neutral"}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setCountDrafts({});
                      setStockCountMode(false);
                    }}
                    className="rounded-xl border border-brand-border px-3 py-2 text-xs font-semibold hover:bg-brand-surfaceTint dark:border-brand-darkBorder"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingBatchCount || countAdjustments.length === 0}
                    onClick={handleCommitBatchCount}
                    className="rounded-xl bg-brand-emerald px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingBatchCount
                      ? "Saving Audit..."
                      : `Commit Audit (${countAdjustments.length})`}
                  </button>
                </div>
              </div>

              <div className="mt-4">
                <label className="mb-1 block text-xs font-semibold">Audit Note / Reason</label>
                <input
                  type="text"
                  value={countNote}
                  onChange={(e) => setCountNote(e.target.value)}
                  placeholder="e.g., Weekly shelf verification"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-brand-border bg-brand-bg text-xs uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
                    <tr>
                      <th className="px-3 py-2.5">Product</th>
                      <th className="px-3 py-2.5 text-right">System Qty</th>
                      <th className="px-3 py-2.5 text-right">Actual Count</th>
                      <th className="px-3 py-2.5 text-right">Variance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
                    {filteredProducts.map((p) => {
                      const raw = countDrafts[p.id];
                      const parsed = raw !== undefined && raw.trim() !== "" ? Number(raw) : p.quantity;
                      const valid = Number.isFinite(parsed) && parsed >= 0;
                      const variance = valid ? Math.round((parsed - p.quantity) * 1000) / 1000 : 0;
                      const changed = valid && Math.abs(variance) > 0.0001;
                      return (
                        <tr key={p.id}>
                          <td className="px-3 py-2.5">
                            <p className="font-semibold">{p.name}</p>
                            <p className="text-[11px] text-brand-muted">
                              {p.sku} • {p.categoryName}
                            </p>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs">
                            {p.quantity} {p.unit}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              aria-label={`Actual count for ${p.name}`}
                              placeholder={String(p.quantity)}
                              value={raw ?? ""}
                              onChange={(e) =>
                                setCountDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                              }
                              className="w-24 rounded-lg border border-brand-border bg-brand-bg px-2.5 py-1.5 text-right font-mono text-xs outline-none focus:border-brand-emerald dark:border-brand-darkBorder dark:bg-brand-darkBg"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <StatusPill
                              label={
                                !changed
                                  ? "Match"
                                  : `${variance > 0 ? "+" : ""}${variance} ${p.unit}`
                              }
                              tone={!changed ? "neutral" : variance > 0 ? "success" : "danger"}
                            />
                          </td>
                        </tr>
                      );
                    })}
                    {filteredProducts.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-3 py-8 text-center text-sm text-brand-muted">
                          No active products match your search.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : viewMode === "TABLE" ? (
            <div className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-brand-border bg-brand-bg text-xs uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
                    <tr>
                      <th className="px-4 py-3">Product</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">SKU / Barcode</th>
                      <th className="px-4 py-3 text-right">Stock</th>
                      <th className="px-4 py-3 text-right">Cost</th>
                      <th className="px-4 py-3 text-right">Selling</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
                    {filteredProducts.map((p) => {
                      const out = p.quantity <= 0;
                      const low = !out && p.quantity <= p.minStockLevel;
                      return (
                        <tr key={p.id} className="hover:bg-brand-bg/50 dark:hover:bg-brand-darkBg/40">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <ProductThumb imageUri={p.imageUri} name={p.name} sizeClass="h-10 w-10" />
                              <div>
                                <p className="font-semibold">{p.name}</p>
                                {p.expiryDate ? (
                                  <p className="text-[11px] text-brand-muted">
                                    Exp: {formatDateOnly(p.expiryDate)}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs">{p.categoryName}</td>
                          <td className="px-4 py-3 font-mono text-xs text-brand-muted">
                            {p.sku}
                            {p.barcode ? <div className="text-[10px]">{p.barcode}</div> : null}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <StatusPill
                              label={`${p.quantity} ${p.unit}`}
                              tone={out ? "danger" : low ? "warning" : "success"}
                            />
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs">
                            {formatMoney(p.purchasePriceMinor, currency)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold">
                            {formatMoney(p.sellingPriceMinor, currency)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjustTarget(p);
                                  setMovementType("RESTOCK");
                                }}
                                title="Adjust Stock"
                                className="rounded-lg bg-brand-surfaceTint px-2.5 py-1.5 text-xs font-semibold text-brand-deep hover:bg-brand-emeraldContainer dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                              >
                                <ArrowLeftRight className="inline h-3.5 w-3.5" /> Stock
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditProductModal(p)}
                                aria-label={`Edit ${p.name}`}
                                className="rounded-lg border border-brand-border p-1.5 hover:bg-brand-surfaceTint dark:border-brand-darkBorder"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleArchive(p)}
                                aria-label={p.archived ? `Unarchive ${p.name}` : `Archive ${p.name}`}
                                className="rounded-lg border border-brand-border p-1.5 text-brand-muted hover:bg-brand-surfaceTint dark:border-brand-darkBorder"
                              >
                                <Archive className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredProducts.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-sm text-brand-muted">
                          No products match your filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredProducts.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col justify-between rounded-2xl border border-brand-border bg-white p-4 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface"
                >
                  <div className="flex items-start gap-3">
                    <ProductThumb imageUri={p.imageUri} name={p.name} sizeClass="h-14 w-14" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{p.name}</p>
                      <p className="text-xs text-brand-muted">{p.categoryName}</p>
                      <div className="mt-1.5">
                        <StatusPill
                          label={`${p.quantity} ${p.unit}`}
                          tone={
                            p.quantity <= 0
                              ? "danger"
                              : p.quantity <= p.minStockLevel
                                ? "warning"
                                : "success"
                          }
                        />
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-brand-border pt-3 dark:border-brand-darkBorder">
                    <div>
                      <p className="text-[11px] text-brand-muted">Retail Price</p>
                      <p className="font-mono text-sm font-bold text-brand-emerald">
                        {formatMoney(p.sellingPriceMinor, currency)}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAdjustTarget(p)}
                        className="rounded-lg bg-brand-surfaceTint px-2.5 py-1.5 text-xs font-semibold text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                      >
                        Adjust
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditProductModal(p)}
                        className="rounded-lg border border-brand-border px-2.5 py-1.5 text-xs font-semibold dark:border-brand-darkBorder"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {tab === "CATEGORIES" && (
        <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
          <form
            onSubmit={handleAddCategory}
            className="h-fit rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface"
          >
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <FolderPlus className="h-4 w-4 text-brand-emerald" /> New Category
            </h2>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Category Name *</label>
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="e.g., Cosmetics"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Description</label>
                <input
                  type="text"
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Optional details"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <button
                type="submit"
                disabled={savingCat}
                className="w-full rounded-xl bg-brand-deep py-2.5 text-xs font-bold text-white hover:bg-brand-deepHover disabled:opacity-60"
              >
                {savingCat ? "Saving..." : "Create Category"}
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
            <h2 className="font-display text-base font-bold">Product Categories</h2>
            <div className="mt-3 divide-y divide-brand-border dark:divide-brand-darkBorder">
              {categories.map((c) => {
                const count = activeProducts.filter((p) => p.categoryName === c.name).length;
                return (
                  <div key={c.id} className="flex items-center justify-between py-3">
                    <div>
                      <p className="text-sm font-semibold">{c.name}</p>
                      <p className="text-xs text-brand-muted">
                        {c.description || "No description"} • {count} product(s)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!db) return;
                        try {
                          await deleteCategoryRecord(db, c.id);
                          notify("Category deleted.", "info");
                        } catch (err) {
                          notify(friendlyFirebaseError(err), "error");
                        }
                      }}
                      aria-label={`Delete ${c.name}`}
                      className="rounded-lg p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === "MOVEMENTS" && (
        <div className="space-y-5">
          {branchTransfers.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
              <div className="flex items-center gap-2 border-b border-brand-border px-4 py-3 dark:border-brand-darkBorder">
                <ArrowLeftRight className="h-4 w-4 text-brand-emerald" />
                <h2 className="font-display text-sm font-bold">
                  Inter-Branch Transfers ({branchTransfers.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-brand-border bg-brand-bg uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Product</th>
                      <th className="px-4 py-2.5">Route</th>
                      <th className="px-4 py-2.5 text-right">Qty</th>
                      <th className="px-4 py-2.5">By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
                    {branchTransfers.slice(0, 25).map((t) => (
                      <tr key={t.id}>
                        <td className="px-4 py-2.5 text-brand-muted">{formatDateTime(t.createdAt)}</td>
                        <td className="px-4 py-2.5 font-semibold">{t.productName}</td>
                        <td className="px-4 py-2.5">
                          {t.fromBranchName} → {t.toBranchName}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold">{t.quantity}</td>
                        <td className="px-4 py-2.5">{t.performedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm dark:border-brand-darkBorder dark:bg-brand-darkSurface">
            <div className="flex items-center gap-2 border-b border-brand-border px-4 py-3 dark:border-brand-darkBorder">
              <History className="h-4 w-4 text-brand-emerald" />
              <h2 className="font-display text-sm font-bold">Stock Movement Ledger</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-brand-border bg-brand-bg text-xs uppercase text-brand-muted dark:border-brand-darkBorder dark:bg-brand-darkBg">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Delta</th>
                    <th className="px-4 py-3 text-right">After</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-border dark:divide-brand-darkBorder">
                  {stockMovements.slice(0, 120).map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2.5 text-xs text-brand-muted">
                      {formatDateTime(m.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 font-medium">{m.productName}</td>
                    <td className="px-4 py-2.5">
                      <StatusPill
                        label={m.movementType}
                        tone={m.quantityDelta >= 0 ? "success" : "warning"}
                      />
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-bold ${
                        m.quantityDelta >= 0 ? "text-brand-emerald" : "text-red-600"
                      }`}
                    >
                      {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">{m.quantityAfter}</td>
                    <td className="px-4 py-2.5 text-xs">{m.reason}</td>
                    <td className="px-4 py-2.5 text-xs text-brand-muted">{m.performedBy}</td>
                  </tr>
                ))}
                {stockMovements.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-brand-muted">
                      No stock movements recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveProduct}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-lg font-bold">
                {editingProduct ? `Edit ${editingProduct.name}` : "Add New Product"}
              </h2>
              <button type="button" onClick={() => setProductModalOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Product Name *</label>
                <input
                  type="text"
                  required
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Category</label>
                <select
                  value={prodCat}
                  onChange={(e) => setProdCat(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                  {!categories.some((c) => c.name === prodCat) && (
                    <option value={prodCat}>{prodCat}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Unit</label>
                <input
                  type="text"
                  value={prodUnit}
                  onChange={(e) => setProdUnit(e.target.value)}
                  placeholder="pcs, kg, carton"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              {!editingProduct && (
                <div>
                  <label className="mb-1 block text-xs font-semibold">SKU (auto if blank)</label>
                  <input
                    type="text"
                    value={prodSku}
                    onChange={(e) => setProdSku(e.target.value)}
                    placeholder="SKU-..."
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold">Barcode</label>
                <input
                  type="text"
                  value={prodBarcode}
                  onChange={(e) => setProdBarcode(e.target.value)}
                  placeholder="Optional barcode"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Cost Price ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={prodCost}
                  onChange={(e) => setProdCost(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Selling Price ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Wholesale Price ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={prodWholesale}
                  onChange={(e) => setProdWholesale(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              {!editingProduct && (
                <div>
                  <label className="mb-1 block text-xs font-semibold">Opening Quantity</label>
                  <input
                    type="number"
                    min="0"
                    value={prodQty}
                    onChange={(e) => setProdQty(e.target.value)}
                    className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold">Min Stock Alert Level</label>
                <input
                  type="number"
                  min="0"
                  value={prodMinStock}
                  onChange={(e) => setProdMinStock(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Expiry Date</label>
                <input
                  type="date"
                  value={prodExpiry}
                  onChange={(e) => setProdExpiry(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div className="sm:col-span-2">
                <ImageUploadField
                  label="Product Photo"
                  value={prodImageUri}
                  onChange={setProdImageUri}
                  previewName={prodName || "Product"}
                  variant="product"
                  helperText="Saved to Firebase so this product photo appears across Stock, POS, and Android logins."
                  onError={(msg) => notify(msg, "error")}
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="rounded-xl border border-brand-border px-4 py-2 text-xs font-semibold dark:border-brand-darkBorder"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="rounded-xl bg-brand-emerald px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {savingProduct ? "Saving..." : editingProduct ? "Save Changes" : "Create Product"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleStockAdjust}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="font-display text-lg font-bold">Adjust Stock: {adjustTarget.name}</h2>
              <button type="button" onClick={() => setAdjustTarget(null)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-brand-muted">
              Current Stock:{" "}
              <strong>
                {adjustTarget.quantity} {adjustTarget.unit}
              </strong>
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">Movement Type</label>
                <select
                  value={movementType}
                  onChange={(e) => setMovementType(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                >
                  <option value="RESTOCK">Restock (+)</option>
                  <option value="ADJUSTMENT">Manual Adjustment (+/-)</option>
                  <option value="DAMAGE">Damaged / Shrinkage (-)</option>
                  <option value="EXPIRED">Expired Write-Off (-)</option>
                  <option value="TRANSFER">Branch Transfer (-)</option>
                </select>
              </div>
              {movementType === "ADJUSTMENT" && (
                <div className="flex gap-2">
                  {(["ADD", "REMOVE"] as const).map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => setAdjustDirection(dir)}
                      className={`flex-1 rounded-xl py-2 text-xs font-bold ${
                        adjustDirection === dir
                          ? "bg-brand-deep text-white"
                          : "border border-brand-border dark:border-brand-darkBorder"
                      }`}
                    >
                      {dir === "ADD" ? "+ Add Stock" : "- Deduct Stock"}
                    </button>
                  ))}
                </div>
              )}
              {movementType === "TRANSFER" && (
                <div>
                  {!caps.featureBranchTransfers ? (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                      <p className="font-bold">Business Plus Required</p>
                      <p className="mt-0.5">
                        Atomic inter-branch stock transfers require Business Plus.{" "}
                        <Link href="/app/billing" className="font-bold underline">
                          Upgrade now
                        </Link>
                      </p>
                    </div>
                  ) : branches.length > 1 ? (
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Destination Branch *</label>
                      <select
                        required
                        value={destBranchId}
                        onChange={(e) => setDestBranchId(e.target.value)}
                        className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                      >
                        <option value="">Select destination branch</option>
                        {branches
                          .filter((b) => b.id !== adjustTarget.branchId)
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Destination Branch</label>
                      <input
                        type="text"
                        value={destBranch}
                        onChange={(e) => setDestBranch(e.target.value)}
                        placeholder="Add a second branch in Branches & Staff first"
                        className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                      />
                    </div>
                  )}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold">Quantity *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Reason *</label>
                <input
                  type="text"
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="e.g., Physical stock count correction"
                  className="w-full rounded-xl border border-brand-border bg-brand-bg px-3 py-2 text-sm outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="rounded-xl border border-brand-border px-4 py-2 text-xs font-semibold dark:border-brand-darkBorder"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAdjust || (movementType === "TRANSFER" && !caps.featureBranchTransfers)}
                className="rounded-xl bg-brand-emerald px-5 py-2 text-xs font-bold text-white disabled:opacity-60"
              >
                {savingAdjust
                  ? "Saving..."
                  : movementType === "TRANSFER" && branches.length > 1
                    ? "Transfer Stock"
                    : "Apply Adjustment"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk CSV Import Modal (Starter+) */}
      {csvModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleBulkCsvImport}
            className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-brand-darkSurface"
          >
            <div className="flex items-center justify-between pb-3">
              <h2 className="flex items-center gap-2 font-display text-lg font-bold">
                <Upload className="h-5 w-5 text-brand-emerald" /> Bulk CSV Product Import
              </h2>
              <button type="button" onClick={() => setCsvModalOpen(false)} aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            {!caps.featureBulkImport ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                <p className="font-bold">Starter Plan &amp; Higher Feature</p>
                <p className="mt-1">
                  Import dozens or hundreds of products at once via CSV on Starter, Professional, or
                  Business Plus. Your current plan ({planCode}) allows manual item entry only.
                </p>
                <Link
                  href="/app/billing"
                  className="mt-3 inline-flex rounded-lg bg-brand-deep px-4 py-2 font-bold text-white"
                >
                  Upgrade to Starter
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-brand-bg p-3 text-xs dark:bg-brand-darkBg">
                  <span>
                    Columns: <code>name,category,sku,barcode,cost,selling,wholesale,qty,min,unit</code>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const sample =
                        "name,category,sku,barcode,cost,selling,wholesale,qty,min,unit\nPeak Milk 400g,Groceries,MILK-400,,1800,2300,2150,40,10,tin\nGolden Penny Pasta,Groceries,PASTA-500,,850,1150,1050,60,15,pack";
                      const blob = new Blob([sample], { type: "text/csv;charset=utf-8" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = "ibkha_products_template.csv";
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(url), 1000);
                    }}
                    className="rounded-lg bg-brand-surfaceTint px-2.5 py-1 font-bold text-brand-deep dark:bg-brand-darkSurfaceVariant dark:text-brand-emeraldLight"
                  >
                    Download Template CSV
                  </button>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold">Upload .csv File</label>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      file.text().then((txt) => setCsvText(txt));
                    }}
                    className="w-full text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold">Or Paste CSV Rows</label>
                  <textarea
                    rows={6}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder="name,category,sku,barcode,cost,selling,wholesale,qty,min,unit&#10;Milo 500g,Beverages,MILO-500,,3200,3900,3700,25,5,tin"
                    className="w-full rounded-xl border border-brand-border bg-brand-bg p-3 font-mono text-xs outline-none dark:border-brand-darkBorder dark:bg-brand-darkBg"
                  />
                </div>

                {csvText.trim() && (
                  <div className="rounded-xl border border-brand-border p-3 text-xs dark:border-brand-darkBorder">
                    <p className="font-bold">
                      Ready to import:{" "}
                      <span className="text-brand-emerald">{parsedCsv.rows.length} product(s)</span>
                      {maxProductsAllowed > 0 && (
                        <span className="ml-2 text-brand-muted">
                          (Plan cap: {activeProducts.length + parsedCsv.rows.length} / {maxProductsAllowed})
                        </span>
                      )}
                    </p>
                    {parsedCsv.errors.length > 0 && (
                      <p className="mt-1 text-red-600">{parsedCsv.errors.slice(0, 3).join(" • ")}</p>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCsvModalOpen(false)}
                    className="rounded-xl border border-brand-border px-4 py-2 text-xs font-semibold dark:border-brand-darkBorder"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={importingCsv || parsedCsv.rows.length === 0}
                    className="rounded-xl bg-brand-emerald px-5 py-2 text-xs font-bold text-white disabled:opacity-60"
                  >
                    {importingCsv ? "Importing..." : `Import ${parsedCsv.rows.length} Products`}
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
