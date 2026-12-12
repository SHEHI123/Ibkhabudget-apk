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
