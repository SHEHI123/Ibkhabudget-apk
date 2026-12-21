export interface FinancialSummary {
  grossSalesMinor: number;
  discountsMinor: number;
  refundsMinor: number;
  netSalesMinor: number;
  cogsMinor: number;
  grossProfitMinor: number;
  operatingExpensesMinor: number;
  netProfitMinor: number;
  cashReceivedMinor: number;
  transferReceivedMinor: number;
  cardReceivedMinor: number;
  totalCashInflowMinor: number;
  totalCashOutflowMinor: number;
  cashPositionMinor: number;
  stockValuationMinor: number;
  customerOutstandingDebtMinor: number;
  supplierOutstandingDebtMinor: number;
  grossMarginPercent: number;
  netMarginPercent: number;
}

export function newUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateInvoiceNumber(prefix: string): string {
  const now = new Date();
  const stamp = `${now.getFullYear().toString().slice(-2)}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate()
  ).padStart(2, "0")}${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

export function generateSku(): string {
  return `SKU-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

export function parseMajorToMinor(input: string): number {
  const clean = input.replace(/,/g, "").trim();
  if (!clean) return 0;
  const num = Number(clean);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function minorToEditableString(minor: number): string {
  if (!minor) return "";
  const val = minor / 100;
  return Number.isInteger(val) ? String(val) : val.toFixed(2);
}

export function computeLineTotalMinor(unitPriceMinor: number, quantity: number): number {
  if (quantity <= 0 || unitPriceMinor <= 0) return 0;
  return Math.round(unitPriceMinor * quantity);
}

export function computeTaxMinor(taxableMinor: number, taxRatePercent: number): number {
  if (taxableMinor <= 0 || taxRatePercent <= 0) return 0;
  return Math.round((taxableMinor * taxRatePercent) / 100);
}

export function currencySymbol(currencyCode = "NGN"): string {
  switch (currencyCode.toUpperCase()) {
    case "NGN":
      return "₦";
    case "USD":
      return "$";
    case "GHS":
      return "₵";
    case "KES":
      return "KSh ";
    case "GBP":
      return "£";
    case "EUR":
      return "€";
    case "XOF":
    case "XAF":
      return "CFA ";
    case "ZAR":
      return "R";
    default:
      return `${currencyCode.toUpperCase()} `;
  }
}

export function formatMoney(minor: number, currencyCode = "NGN", compact = false): string {
  const symbol = currencySymbol(currencyCode);
  const safeMinor = Number.isFinite(minor) ? minor : 0;
  const sign = safeMinor < 0 ? "-" : "";
  const major = Math.abs(safeMinor) / 100;

  if (compact) {
    if (major >= 1_000_000) return `${sign}${symbol}${(major / 1_000_000).toFixed(2)}M`;
    if (major >= 100_000) return `${sign}${symbol}${(major / 1_000).toFixed(1)}K`;
  }

  const hasFraction = Math.abs(safeMinor) % 100 !== 0;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2
  }).format(major);
  return `${sign}${symbol}${formatted}`;
}

export function computeSummary(params: {
  grossSalesMinor: number;
  discountsMinor: number;
  refundsMinor: number;
  cogsMinor: number;
  operatingExpensesMinor: number;
  cashReceivedMinor: number;
  transferReceivedMinor: number;
  cardReceivedMinor: number;
  cashOutflowMinor: number;
  stockValuationMinor: number;
  customerCreditChargesMinor: number;
  customerDebtPaymentsMinor: number;
  customerAdjustmentsMinor: number;
  supplierCreditPurchasesMinor: number;
  supplierPaymentsMinor: number;
  supplierAdjustmentsMinor: number;
}): FinancialSummary {
  const netSalesMinor = Math.max(
    0,
    params.grossSalesMinor - params.discountsMinor - params.refundsMinor
  );
  const grossProfitMinor = netSalesMinor - params.cogsMinor;
  const netProfitMinor = grossProfitMinor - params.operatingExpensesMinor;
  const totalCashInflowMinor =
    params.cashReceivedMinor + params.transferReceivedMinor + params.cardReceivedMinor;
  const cashPositionMinor = totalCashInflowMinor - params.cashOutflowMinor;
  const customerOutstandingDebtMinor = Math.max(
    0,
    params.customerCreditChargesMinor -
      params.customerDebtPaymentsMinor -
      params.customerAdjustmentsMinor
  );
  const supplierOutstandingDebtMinor = Math.max(
    0,
    params.supplierCreditPurchasesMinor -
      params.supplierPaymentsMinor -
      params.supplierAdjustmentsMinor
  );
  const grossMarginPercent =
    netSalesMinor > 0 ? Number(((grossProfitMinor * 100) / netSalesMinor).toFixed(2)) : 0;
  const netMarginPercent =
    netSalesMinor > 0 ? Number(((netProfitMinor * 100) / netSalesMinor).toFixed(2)) : 0;

  return {
    grossSalesMinor: params.grossSalesMinor,
    discountsMinor: params.discountsMinor,
    refundsMinor: params.refundsMinor,
    netSalesMinor,
    cogsMinor: params.cogsMinor,
    grossProfitMinor,
    operatingExpensesMinor: params.operatingExpensesMinor,
    netProfitMinor,
    cashReceivedMinor: params.cashReceivedMinor,
    transferReceivedMinor: params.transferReceivedMinor,
    cardReceivedMinor: params.cardReceivedMinor,
    totalCashInflowMinor,
    totalCashOutflowMinor: params.cashOutflowMinor,
    cashPositionMinor,
    stockValuationMinor: params.stockValuationMinor,
    customerOutstandingDebtMinor,
    supplierOutstandingDebtMinor,
    grossMarginPercent,
    netMarginPercent
  };
}

export function formatDateTime(ts: number): string {
  if (!ts) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(ts));
}

export function formatDateOnly(ts: number): string {
  if (!ts) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(ts));
}

export interface PeriodSalesSlice {
  id: string;
  branchId: string;
  status: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  totalCostMinor: number;
  cashierName: string;
  createdAt: number;
}

export interface PeriodExpenseSlice {
  branchId: string;
  categoryName: string;
  amountMinor: number;
  transactionDate: number;
  createdAt: number;
}

export interface PeriodCashSlice {
  branchId: string;
  direction: string;
  paymentMethod: string;
  amountMinor: number;
  createdAt: number;
}

export interface PeriodPurchaseSlice {
  supplierId?: string | null;
  status: string;
  totalMinor: number;
  balanceDueMinor: number;
}

export interface PeriodProductSlice {
  id: string;
  branchId: string;
  name: string;
  sku: string;
  categoryName: string;
  purchasePriceMinor: number;
  sellingPriceMinor: number;
  quantity: number;
  minStockLevel: number;
  unit: string;
  expiryDate?: number | null;
  archived: boolean;
}

export interface PeriodDebtSlice {
  id: string;
  customerName: string;
  originalAmountMinor: number;
  adjustmentsMinor: number;
  dueDate?: number | null;
  createdAt: number;
}

export function computePeriodFinancialSummary(params: {
  sales: PeriodSalesSlice[];
  expenses: PeriodExpenseSlice[];
  cashTransactions: PeriodCashSlice[];
  products: PeriodProductSlice[];
  customerDebts: Array<{ originalAmountMinor: number; adjustmentsMinor: number }>;
  debtPayments: Array<{ amountMinor: number }>;
  purchases: PeriodPurchaseSlice[];
  supplierPayments: Array<{ amountMinor: number }>;
}): FinancialSummary {
  const activeSales = params.sales.filter((s) => s.status !== "REVERSED");
  const reversedSales = params.sales.filter((s) => s.status === "REVERSED");

  // Gross revenue is subtotal + tax across period sales BEFORE subtracting discounts or reversals
  const grossSalesMinor = params.sales.reduce((a, s) => a + s.subtotalMinor + s.taxMinor, 0);
  const discountsMinor = params.sales.reduce((a, s) => a + s.discountMinor, 0);
  const refundsMinor = reversedSales.reduce((a, s) => a + s.totalMinor, 0);
  const cogsMinor = activeSales.reduce((a, s) => a + s.totalCostMinor, 0);
  const operatingExpensesMinor = params.expenses.reduce((a, e) => a + e.amountMinor, 0);

  const inflows = params.cashTransactions.filter((c) => c.direction === "INFLOW");
  const cashReceivedMinor = inflows
    .filter((c) => c.paymentMethod !== "TRANSFER" && c.paymentMethod !== "CARD" && c.paymentMethod !== "SPLIT")
    .reduce((a, c) => a + c.amountMinor, 0);
  const transferReceivedMinor = inflows
    .filter((c) => c.paymentMethod === "TRANSFER")
    .reduce((a, c) => a + c.amountMinor, 0);
  const cardReceivedMinor = inflows
    .filter((c) => c.paymentMethod === "CARD" || c.paymentMethod === "SPLIT")
    .reduce((a, c) => a + c.amountMinor, 0);
  const cashOutflowMinor = params.cashTransactions
    .filter((c) => c.direction === "OUTFLOW")
    .reduce((a, c) => a + c.amountMinor, 0);

  const stockValuationMinor = params.products
    .filter((p) => !p.archived)
    .reduce((a, p) => a + computeLineTotalMinor(p.purchasePriceMinor, Math.max(0, p.quantity)), 0);

  const customerCreditChargesMinor = params.customerDebts.reduce(
    (a, d) => a + d.originalAmountMinor,
    0
  );
  const customerAdjustmentsMinor = params.customerDebts.reduce(
    (a, d) => a + d.adjustmentsMinor,
    0
  );
  const customerDebtPaymentsMinor = params.debtPayments.reduce((a, p) => a + p.amountMinor, 0);

  // Registered suppliers track payments via supplier_payments; walk-in purchases carry balanceDueMinor directly
  const nonReturnedPurchases = params.purchases.filter((p) => p.status !== "RETURNED");
  const registeredTotal = nonReturnedPurchases
    .filter((p) => Boolean(p.supplierId && p.supplierId.trim()))
    .reduce((a, p) => a + p.totalMinor, 0);
  const walkInUnpaid = nonReturnedPurchases
    .filter((p) => !p.supplierId || !p.supplierId.trim())
    .reduce((a, p) => a + p.balanceDueMinor, 0);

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
    supplierCreditPurchasesMinor: registeredTotal + walkInUnpaid,
    supplierPaymentsMinor: params.supplierPayments.reduce((a, p) => a + p.amountMinor, 0),
    supplierAdjustmentsMinor: 0
  });
}

export interface ExpenseBreakdownRow {
  category: string;
  amountMinor: number;
  count: number;
  sharePercent: number;
}

export function computeExpenseBreakdown(expenses: PeriodExpenseSlice[]): ExpenseBreakdownRow[] {
  const total = expenses.reduce((a, e) => a + e.amountMinor, 0);
  const map = new Map<string, { amountMinor: number; count: number }>();
  for (const e of expenses) {
    const key = e.categoryName.trim() || "Other";
    const cur = map.get(key) ?? { amountMinor: 0, count: 0 };
    cur.amountMinor += e.amountMinor;
    cur.count += 1;
    map.set(key, cur);
  }
  return Array.from(map.entries())
    .map(([category, v]) => ({
      category,
      amountMinor: v.amountMinor,
      count: v.count,
      sharePercent: total > 0 ? Number(((v.amountMinor * 100) / total).toFixed(1)) : 0
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor);
}

export interface DebtAgingBucket {
  label: string;
  count: number;
  amountMinor: number;
}

export interface DebtAgingSummary {
  totalOutstandingMinor: number;
  buckets: DebtAgingBucket[];
  overdueAccounts: Array<{
    id: string;
    customerName: string;
    outstandingMinor: number;
    daysOverdue: number;
  }>;
}

export function computeDebtAging(
  debts: PeriodDebtSlice[],
  debtPayments: Array<{ debtId: string; amountMinor: number }>,
  nowMs = Date.now()
): DebtAgingSummary {
  const paidMap = new Map<string, number>();
  for (const p of debtPayments) {
    paidMap.set(p.debtId, (paidMap.get(p.debtId) ?? 0) + p.amountMinor);
  }

  let currentMinor = 0;
  let currentCount = 0;
  let b1_30Minor = 0;
  let b1_30Count = 0;
  let b31_60Minor = 0;
  let b31_60Count = 0;
  let b60PlusMinor = 0;
  let b60PlusCount = 0;
  const overdueAccounts: DebtAgingSummary["overdueAccounts"] = [];

  for (const d of debts) {
    const paid = paidMap.get(d.id) ?? 0;
    const outstanding = Math.max(0, d.originalAmountMinor - d.adjustmentsMinor - paid);
    if (outstanding <= 0) continue;

    const due = d.dueDate ?? d.createdAt;
    const daysOverdue = Math.floor((nowMs - due) / 86_400_000);
    if (daysOverdue <= 0) {
      currentMinor += outstanding;
      currentCount += 1;
    } else if (daysOverdue <= 30) {
      b1_30Minor += outstanding;
      b1_30Count += 1;
      overdueAccounts.push({ id: d.id, customerName: d.customerName, outstandingMinor: outstanding, daysOverdue });
    } else if (daysOverdue <= 60) {
      b31_60Minor += outstanding;
      b31_60Count += 1;
      overdueAccounts.push({ id: d.id, customerName: d.customerName, outstandingMinor: outstanding, daysOverdue });
    } else {
      b60PlusMinor += outstanding;
      b60PlusCount += 1;
      overdueAccounts.push({ id: d.id, customerName: d.customerName, outstandingMinor: outstanding, daysOverdue });
    }
  }

  overdueAccounts.sort((a, b) => b.daysOverdue - a.daysOverdue || b.outstandingMinor - a.outstandingMinor);

  return {
    totalOutstandingMinor: currentMinor + b1_30Minor + b31_60Minor + b60PlusMinor,
    buckets: [
      { label: "Not Yet Due / Current", count: currentCount, amountMinor: currentMinor },
      { label: "1–30 Days Overdue", count: b1_30Count, amountMinor: b1_30Minor },
      { label: "31–60 Days Overdue", count: b31_60Count, amountMinor: b31_60Minor },
      { label: "60+ Days Overdue", count: b60PlusCount, amountMinor: b60PlusMinor }
    ],
    overdueAccounts
  };
}

export interface ProductProfitStat {
  productId: string;
  productName: string;
  unitsSold: number;
  revenueMinor: number;
  costMinor: number;
  profitMinor: number;
  marginPercent: number;
}

export function computeProductIntelligence(
  scopedSales: Array<{ id: string; status: string }>,
  saleItems: Array<{
    saleId: string;
    productId: string;
    productName: string;
    quantity: number;
    lineTotalMinor: number;
    lineCostMinor: number;
  }>
): ProductProfitStat[] {
  const validSaleIds = new Set(
    scopedSales.filter((s) => s.status !== "REVERSED").map((s) => s.id)
  );
  const byProd = new Map<
    string,
    { productName: string; unitsSold: number; revenueMinor: number; costMinor: number }
  >();

  for (const item of saleItems) {
    if (!validSaleIds.has(item.saleId)) continue;
    const cur = byProd.get(item.productId) ?? {
      productName: item.productName,
      unitsSold: 0,
      revenueMinor: 0,
      costMinor: 0
    };
    cur.unitsSold += item.quantity;
    cur.revenueMinor += item.lineTotalMinor;
    cur.costMinor += item.lineCostMinor;
    byProd.set(item.productId, cur);
  }

  return Array.from(byProd.entries())
    .map(([productId, v]) => {
      const profitMinor = v.revenueMinor - v.costMinor;
      return {
        productId,
        productName: v.productName,
        unitsSold: Number(v.unitsSold.toFixed(2)),
        revenueMinor: v.revenueMinor,
        costMinor: v.costMinor,
        profitMinor,
        marginPercent:
          v.revenueMinor > 0 ? Number(((profitMinor * 100) / v.revenueMinor).toFixed(1)) : 0
      };
    })
    .sort((a, b) => b.profitMinor - a.profitMinor || b.revenueMinor - a.revenueMinor);
}

export interface DeadAndExpiringStockResult {
  deadStockItems: Array<{
    productId: string;
    name: string;
    quantity: number;
    unit: string;
    lockedCostMinor: number;
  }>;
  deadStockLockedMinor: number;
  expiringSoonItems: Array<{
    productId: string;
    name: string;
    quantity: number;
    unit: string;
    expiryDate: number;
    daysLeft: number;
    atRiskCostMinor: number;
  }>;
  expiringRiskMinor: number;
}

export function computeDeadAndExpiringStock(
  products: PeriodProductSlice[],
  recentValidSales: Array<{ id: string; status: string; createdAt: number }>,
  saleItems: Array<{ saleId: string; productId: string }>,
  nowMs = Date.now(),
  deadWindowDays = 30,
  expiryWindowDays = 30
): DeadAndExpiringStockResult {
  const deadCutoff = nowMs - deadWindowDays * 86_400_000;
  const recentSaleIds = new Set(
    recentValidSales
      .filter((s) => s.status !== "REVERSED" && s.createdAt >= deadCutoff)
      .map((s) => s.id)
  );
  const soldProdIds = new Set(
    saleItems.filter((i) => recentSaleIds.has(i.saleId)).map((i) => i.productId)
  );

  const active = products.filter((p) => !p.archived && p.quantity > 0);
  const deadStockItems = active
    .filter((p) => !soldProdIds.has(p.id))
    .map((p) => ({
      productId: p.id,
      name: p.name,
      quantity: p.quantity,
      unit: p.unit,
      lockedCostMinor: computeLineTotalMinor(p.purchasePriceMinor, p.quantity)
    }))
    .sort((a, b) => b.lockedCostMinor - a.lockedCostMinor);

  const expiryCutoff = nowMs + expiryWindowDays * 86_400_000;
  const expiringSoonItems = active
    .filter((p) => typeof p.expiryDate === "number" && p.expiryDate > 0 && p.expiryDate <= expiryCutoff)
    .map((p) => {
      const expiryDate = p.expiryDate ?? nowMs;
      return {
        productId: p.id,
        name: p.name,
        quantity: p.quantity,
        unit: p.unit,
        expiryDate,
        daysLeft: Math.ceil((expiryDate - nowMs) / 86_400_000),
        atRiskCostMinor: computeLineTotalMinor(p.purchasePriceMinor, p.quantity)
      };
    })
    .sort((a, b) => a.expiryDate - b.expiryDate);

  return {
    deadStockItems,
    deadStockLockedMinor: deadStockItems.reduce((a, i) => a + i.lockedCostMinor, 0),
    expiringSoonItems,
    expiringRiskMinor: expiringSoonItems.reduce((a, i) => a + i.atRiskCostMinor, 0)
  };
}

export interface StaffPerformanceRow {
  staffName: string;
  salesCount: number;
  revenueMinor: number;
  discountsMinor: number;
  reversalsCount: number;
  avgBasketMinor: number;
}

export function computeStaffPerformance(sales: PeriodSalesSlice[]): StaffPerformanceRow[] {
  const map = new Map<
    string,
    { salesCount: number; revenueMinor: number; discountsMinor: number; reversalsCount: number }
  >();
  for (const s of sales) {
    const name = s.cashierName.trim() || "Owner";
    const cur = map.get(name) ?? {
      salesCount: 0,
      revenueMinor: 0,
      discountsMinor: 0,
      reversalsCount: 0
    };
    if (s.status === "REVERSED") {
      cur.reversalsCount += 1;
    } else {
      cur.salesCount += 1;
      cur.revenueMinor += s.totalMinor;
      cur.discountsMinor += s.discountMinor;
    }
    map.set(name, cur);
  }
  return Array.from(map.entries())
    .map(([staffName, v]) => ({
      staffName,
      salesCount: v.salesCount,
      revenueMinor: v.revenueMinor,
      discountsMinor: v.discountsMinor,
      reversalsCount: v.reversalsCount,
      avgBasketMinor: v.salesCount > 0 ? Math.round(v.revenueMinor / v.salesCount) : 0
    }))
    .sort((a, b) => b.revenueMinor - a.revenueMinor);
}

export interface BranchComparisonRow {
  branchId: string;
  branchName: string;
  salesCount: number;
  netSalesMinor: number;
  cogsMinor: number;
  expensesMinor: number;
  netProfitMinor: number;
  stockValueMinor: number;
}

export function computeBranchComparison(params: {
  branches: Array<{ id: string; name: string }>;
  sales: PeriodSalesSlice[];
  expenses: PeriodExpenseSlice[];
  products: PeriodProductSlice[];
}): BranchComparisonRow[] {
  return params.branches.map((branch) => {
    const bSales = params.sales.filter((s) => s.branchId === branch.id && s.status !== "REVERSED");
    const bExpenses = params.expenses.filter((e) => e.branchId === branch.id);
    const bProducts = params.products.filter((p) => !p.archived && p.branchId === branch.id);
    const netSalesMinor = bSales.reduce((a, s) => a + s.totalMinor, 0);
    const cogsMinor = bSales.reduce((a, s) => a + s.totalCostMinor, 0);
    const expensesMinor = bExpenses.reduce((a, e) => a + e.amountMinor, 0);
    const stockValueMinor = bProducts.reduce(
      (a, p) => a + computeLineTotalMinor(p.purchasePriceMinor, Math.max(0, p.quantity)),
      0
    );
    return {
      branchId: branch.id,
      branchName: branch.name,
      salesCount: bSales.length,
      netSalesMinor,
      cogsMinor,
      expensesMinor,
      netProfitMinor: netSalesMinor - cogsMinor - expensesMinor,
      stockValueMinor
    };
  });
}

export interface TaxSummary {
  taxableSalesMinor: number;
  vatCollectedMinor: number;
  taxedInvoicesCount: number;
}

export function computeTaxSummary(sales: PeriodSalesSlice[]): TaxSummary {
  const valid = sales.filter((s) => s.status !== "REVERSED");
  const taxed = valid.filter((s) => s.taxMinor > 0);
  return {
    taxableSalesMinor: taxed.reduce((a, s) => a + Math.max(0, s.subtotalMinor - s.discountMinor), 0),
    vatCollectedMinor: taxed.reduce((a, s) => a + s.taxMinor, 0),
    taxedInvoicesCount: taxed.length
  };
}

export interface CsvProductImportRow {
  name: string;
  categoryName: string;
  sku: string;
  barcode: string;
  purchasePriceMinor: number;
  sellingPriceMinor: number;
  wholesalePriceMinor: number;
  quantity: number;
  minStockLevel: number;
  unit: string;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseProductCsv(csvText: string): {
  rows: CsvProductImportRow[];
  errors: string[];
} {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { rows: [], errors: ["CSV file is empty."] };

  const firstCells = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstCells.some((c) => c.includes("name") || c.includes("product")) &&
    firstCells.some((c) => c.includes("price") || c.includes("cost") || c.includes("qty") || c.includes("stock"));

  const colIdx = (aliases: string[], fallback: number): number => {
    if (!hasHeader) return fallback;
    const found = firstCells.findIndex((c) => aliases.some((a) => c.includes(a)));
    return found >= 0 ? found : -1;
  };

  const nameIdx = colIdx(["name", "product"], 0);
  const catIdx = colIdx(["category", "cat"], 1);
  const skuIdx = colIdx(["sku", "code"], 2);
  const barcodeIdx = colIdx(["barcode", "ean"], 3);
  const costIdx = colIdx(["cost", "purchase", "buy"], 4);
  const sellIdx = colIdx(["sell", "retail", "price"], 5);
  const wholeIdx = colIdx(["wholesale", "bulk"], 6);
  const qtyIdx = colIdx(["qty", "quantity", "stock"], 7);
  const minIdx = colIdx(["min", "reorder", "alert"], 8);
  const unitIdx = colIdx(["unit", "uom"], 9);

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const rows: CsvProductImportRow[] = [];
  const errors: string[] = [];

  dataLines.forEach((line, i) => {
    const cells = splitCsvLine(line);
    const lineNum = hasHeader ? i + 2 : i + 1;
    const rawName = (nameIdx >= 0 ? cells[nameIdx] : cells[0])?.trim() ?? "";
    if (!rawName) {
      errors.push(`Row ${lineNum}: Missing product name.`);
      return;
    }
    const costRaw = costIdx >= 0 ? cells[costIdx] ?? "0" : "0";
    const sellRaw = sellIdx >= 0 ? cells[sellIdx] ?? "0" : "0";
    const wholeRaw = wholeIdx >= 0 ? cells[wholeIdx] ?? "0" : "0";
    const qtyRaw = Number((qtyIdx >= 0 ? cells[qtyIdx] ?? "0" : "0").replace(/,/g, ""));
    const minRaw = Number((minIdx >= 0 ? cells[minIdx] ?? "5" : "5").replace(/,/g, ""));

    rows.push({
      name: rawName.slice(0, 160),
      categoryName: (catIdx >= 0 ? cells[catIdx] : "General")?.trim() || "General",
      sku: (skuIdx >= 0 ? cells[skuIdx] : "")?.trim() || generateSku(),
      barcode: (barcodeIdx >= 0 ? cells[barcodeIdx] : "")?.trim() || "",
      purchasePriceMinor: parseMajorToMinor(costRaw),
      sellingPriceMinor: parseMajorToMinor(sellRaw),
      wholesalePriceMinor: parseMajorToMinor(wholeRaw),
      quantity: Number.isFinite(qtyRaw) && qtyRaw >= 0 ? qtyRaw : 0,
      minStockLevel: Number.isFinite(minRaw) && minRaw >= 0 ? minRaw : 5,
      unit: (unitIdx >= 0 ? cells[unitIdx] : "pcs")?.trim() || "pcs"
    });
  });

  return { rows, errors };
}

