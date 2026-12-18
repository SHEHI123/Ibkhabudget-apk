export type PaymentMethod = "CASH" | "TRANSFER" | "CARD" | "CREDIT" | "SPLIT";
export type SaleStatus = "COMPLETED" | "PARTIAL" | "CREDIT" | "REVERSED";
export type PurchaseStatus = "CONFIRMED" | "PARTIAL" | "CREDIT" | "RETURNED";
export type StaffRoleCode =
  | "OWNER"
  | "ADMIN"
  | "MANAGER"
  | "CASHIER"
  | "INVENTORY_MANAGER"
  | "ACCOUNTANT";
export type BillingCycle = "MONTHLY" | "ANNUAL";
export type SubscriptionStatus =
  | "ACTIVE"
  | "GRACE"
  | "PENDING_VERIFICATION"
  | "EXPIRED"
  | "CANCELLED";

export interface UserProfile {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  avatarUri?: string | null;
  emailVerified: boolean;
  suspended: boolean;
  lastLoginAt?: number | null;
  lastSeenAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface Business {
  id: string;
  ownerUserId: string;
  name: string;
  category: string;
  logoUri?: string | null;
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  country: string;
  currencyCode: string;
  openingDate: number;
  taxRatePercent: number;
  taxEnabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Branch {
  id: string;
  ownerUserId: string;
  businessId: string;
  name: string;
  address: string;
  phone: string;
  defaultBranch: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface BusinessSettings {
  id: string;
  ownerUserId: string;
  businessId: string;
  lowStockAlertEnabled: boolean;
  expiryAlertDays: number;
  overdueDebtAlertEnabled: boolean;
  receiptFooter: string;
  enableWholesalePricing: boolean;
  allowNegativeStock: boolean;
  dailySalesTargetMinor?: number;
  monthlySalesTargetMinor?: number;
  createdAt: number;
  updatedAt: number;
}

export interface BusinessMember {
  id: string;
  ownerUserId: string;
  businessId: string;
  userId?: string | null;
  staffName: string;
  staffEmail: string;
  staffPhone: string;
  roleCode: StaffRoleCode;
  branchId?: string | null;
  operatorPinHash?: string | null;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface StaffAccessGrant {
  id: string;
  businessId: string;
  ownerUserId: string;
  staffUid: string;
  staffEmail: string;
  staffName: string;
  memberId: string;
  roleCode: StaffRoleCode;
  branchId?: string | null;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Category {
  id: string;
  ownerUserId: string;
  businessId: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface ExpenseCategory {
  id: string;
  ownerUserId: string;
  businessId: string;
  name: string;
  iconKey: string;
  createdAt: number;
  updatedAt: number;
}

export interface Product {
  id: string;
  ownerUserId: string;
  businessId: string;
  branchId: string;
  categoryId?: string | null;
  categoryName: string;
  name: string;
  sku: string;
  barcode: string;
  imageUri?: string | null;
  purchasePriceMinor: number;
  sellingPriceMinor: number;
  wholesalePriceMinor: number;
  quantity: number;
  minStockLevel: number;
  unit: string;
  expiryDate?: number | null;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface StockMovement {
  id: string;
  ownerUserId: string;
  businessId: string;
  branchId: string;
  productId: string;
  productName: string;
  movementType: string;
  quantityDelta: number;
  quantityAfter: number;
  unitCostMinor: number;
  reason: string;
  referenceId?: string | null;
  performedBy: string;
  createdAt: number;
}

export interface Sale {
  id: string;
  ownerUserId: string;
  businessId: string;
  branchId: string;
  invoiceNumber: string;
  customerId?: string | null;
  customerName: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  totalCostMinor: number;
  amountPaidMinor: number;
  balanceDueMinor: number;
  paymentMethod: PaymentMethod;
  status: SaleStatus;
  notes: string;
  cashierName: string;
  createdAt: number;
  updatedAt: number;
}

export interface SaleItem {
  id: string;
  ownerUserId: string;
  businessId: string;
  saleId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitSellingPriceMinor: number;
  unitPurchaseCostMinor: number;
  lineTotalMinor: number;
  lineCostMinor: number;
  createdAt: number;
}

export interface SalePayment {
  id: string;
  ownerUserId: string;
  businessId: string;
  saleId: string;
  paymentMethod: string;
  amountMinor: number;
  reference: string;
  receivedBy: string;
  createdAt: number;
}

export interface Purchase {
  id: string;
  ownerUserId: string;
  businessId: string;
  branchId: string;
  supplierId?: string | null;
  supplierName: string;
  invoiceNumber: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  amountPaidMinor: number;
  balanceDueMinor: number;
  status: PurchaseStatus;
  notes: string;
  recordedBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface PurchaseItem {
  id: string;
  ownerUserId: string;
  businessId: string;
  purchaseId: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPurchasePriceMinor: number;
  lineTotalMinor: number;
  createdAt: number;
}

export interface Supplier {
  id: string;
  ownerUserId: string;
  businessId: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export interface SupplierPayment {
  id: string;
  ownerUserId: string;
  businessId: string;
  supplierId: string;
  purchaseId?: string | null;
  amountMinor: number;
  paymentMethod: string;
  reference: string;
  notes: string;
  recordedBy: string;
  createdAt: number;
}

export interface Customer {
  id: string;
  ownerUserId: string;
  businessId: string;
  fullName: string;
  phone: string;
  address: string;
  email: string;
  notes: string;
  registeredAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface CustomerDebt {
  id: string;
  ownerUserId: string;
  businessId: string;
  customerId: string;
  customerName: string;
  saleId?: string | null;
  invoiceNumber: string;
  originalAmountMinor: number;
  adjustmentsMinor: number;
  dueDate?: number | null;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export interface DebtPayment {
  id: string;
  ownerUserId: string;
  businessId: string;
  debtId: string;
  customerId: string;
  amountMinor: number;
  paymentMethod: string;
  receiptNumber: string;
  notes: string;
  recordedBy: string;
  createdAt: number;
}

export interface Expense {
  id: string;
  ownerUserId: string;
  businessId: string;
  branchId: string;
  title: string;
  categoryName: string;
  amountMinor: number;
  description: string;
  paymentMethod: string;
  transactionDate: number;
  receiptImageUri?: string | null;
  recordedBy: string;
  editHistoryJson: string;
  createdAt: number;
  updatedAt: number;
}

export interface CashTransaction {
  id: string;
  ownerUserId: string;
  businessId: string;
  branchId: string;
  direction: "INFLOW" | "OUTFLOW";
  sourceType: string;
  referenceId: string;
  paymentMethod: string;
  amountMinor: number;
  description: string;
  createdAt: number;
}

export interface ReturnRecord {
  id: string;
  ownerUserId: string;
  businessId: string;
  saleId?: string | null;
  purchaseId?: string | null;
  returnType: string;
  totalAmountMinor: number;
  reason: string;
  authorizedBy: string;
  createdAt: number;
}

export interface NotificationRecord {
  id: string;
  ownerUserId: string;
  businessId: string;
  type: string;
  title: string;
  message: string;
  referenceId?: string | null;
  read: boolean;
  createdAt: number;
}

export interface AuditLog {
  id: string;
  ownerUserId: string;
  businessId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: number;
}

export interface BranchTransfer {
  id: string;
  ownerUserId: string;
  businessId: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  productId: string;
  productName: string;
  quantity: number;
  notes: string;
  performedBy: string;
  createdAt: number;
}

export interface CashShift {
  id: string;
  ownerUserId: string;
  businessId: string;
  branchId: string;
  operatorName: string;
  status: "OPEN" | "CLOSED";
  openingFloatMinor: number;
  expectedCashMinor: number;
  countedCashMinor: number;
  varianceMinor: number;
  transferTotalMinor: number;
  cardTotalMinor: number;
  cashSalesMinor: number;
  cashExpensesMinor: number;
  notes: string;
  openedAt: number;
  closedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface QuoteLineItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPriceMinor: number;
  unitSellingPriceMinor?: number;
  lineTotalMinor: number;
}

export function parseQuoteItems(itemsSummaryJson: string | undefined | null): QuoteLineItem[] {
  if (!itemsSummaryJson) return [];
  try {
    const raw = JSON.parse(itemsSummaryJson);
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((it): it is Record<string, unknown> => typeof it === "object" && it !== null)
      .map((it) => {
        const qty = Number(it.quantity ?? 0);
        const unitPrice = Number(it.unitSellingPriceMinor ?? it.unitPriceMinor ?? 0);
        const lineTotal = Number(it.lineTotalMinor ?? Math.round(qty * unitPrice));
        return {
          productId: String(it.productId ?? ""),
          productName: String(it.productName ?? "Item"),
          quantity: Number.isFinite(qty) ? qty : 0,
          unitPriceMinor: Number.isFinite(unitPrice) ? Math.round(unitPrice) : 0,
          unitSellingPriceMinor: Number.isFinite(unitPrice) ? Math.round(unitPrice) : 0,
          lineTotalMinor: Number.isFinite(lineTotal) ? Math.round(lineTotal) : 0
        };
      });
  } catch {
    return [];
  }
}

export interface QuoteRecord {
  id: string;
  ownerUserId: string;
  businessId: string;
  branchId: string;
  quoteNumber: string;
  customerId?: string | null;
  customerName: string;
  customerPhone: string;
  itemsSummaryJson: string;
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  validUntil: number;
  status: "DRAFT" | "SENT" | "CONVERTED" | "EXPIRED";
  convertedSaleId?: string | null;
  notes: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface PlanCapabilities {
  featureBulkImport: boolean;
  featureQuotes: boolean;
  featureWholesale: boolean;
  featureStarterReports: boolean;
  featureCashShifts: boolean;
  featureAutoReorder: boolean;
  featureDeepAnalytics: boolean;
  featureBranchTransfers: boolean;
  featureAuditExport: boolean;
}

export interface SubscriptionPlan extends Partial<PlanCapabilities> {
  code: string;
  name: string;
  monthlyPriceMinor: number;
  annualPriceMinor: number;
  maxProducts: number;
  maxBusinesses: number;
  maxBranches: number;
  maxStaff: number;
  monthlyExportLimit: number;
  featuresSummary: string;
}

export interface Subscription {
  id: string;
  userId: string;
  planCode: string;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  startedAt: number;
  renewsAt: number;
  graceEndsAt?: number | null;
  updatedAt: number;
}

export interface SubscriptionPayment {
  id: string;
  userId: string;
  subscriptionId: string;
  planCode: string;
  billingCycle: BillingCycle;
  amountMinor: number;
  provider: string;
  reference: string;
  trackingReference?: string | null;
  virtualAccountNumber?: string | null;
  virtualBankName?: string | null;
  virtualAccountName?: string | null;
  accountExpiresAt?: string | null;
  verificationStatus: string;
  createdAt: number;
}

export interface SupportTicket {
  id: string;
  userId: string;
  businessId?: string | null;
  userEmail: string;
  subject: string;
  message: string;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  status: "OPEN" | "IN_PROGRESS" | "WAITING_CUSTOMER" | "RESOLVED" | "CLOSED";
  resolutionNotes?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AdminAnnouncement {
  id: string;
  title: string;
  body: string;
  targetPlan: string;
  channel: string;
  createdAt: number;
}
