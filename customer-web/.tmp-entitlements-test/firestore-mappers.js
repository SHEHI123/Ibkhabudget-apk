"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_PLANS = void 0;
exports.mapUserProfile = mapUserProfile;
exports.mapBusiness = mapBusiness;
exports.mapBranch = mapBranch;
exports.mapBusinessSettings = mapBusinessSettings;
exports.mapBusinessMember = mapBusinessMember;
exports.mapCategory = mapCategory;
exports.mapExpenseCategory = mapExpenseCategory;
exports.mapProduct = mapProduct;
exports.mapStockMovement = mapStockMovement;
exports.mapSale = mapSale;
exports.mapSaleItem = mapSaleItem;
exports.mapSalePayment = mapSalePayment;
exports.mapPurchase = mapPurchase;
exports.mapPurchaseItem = mapPurchaseItem;
exports.mapSupplier = mapSupplier;
exports.mapSupplierPayment = mapSupplierPayment;
exports.mapCustomer = mapCustomer;
exports.mapCustomerDebt = mapCustomerDebt;
exports.mapDebtPayment = mapDebtPayment;
exports.mapExpense = mapExpense;
exports.mapCashTransaction = mapCashTransaction;
exports.mapReturn = mapReturn;
exports.mapNotification = mapNotification;
exports.mapAuditLog = mapAuditLog;
exports.mapBranchTransfer = mapBranchTransfer;
exports.mapCashShift = mapCashShift;
exports.mapQuote = mapQuote;
exports.mapSubscriptionPlan = mapSubscriptionPlan;
exports.mapSubscription = mapSubscription;
exports.mapSubscriptionPayment = mapSubscriptionPayment;
exports.mapSupportTicket = mapSupportTicket;
exports.mapAnnouncement = mapAnnouncement;
const firestore_1 = require("firebase/firestore");
function tsMillis(raw, fallback = Date.now()) {
    if (raw instanceof firestore_1.Timestamp)
        return raw.toMillis();
    if (raw && typeof raw === "object" && "toMillis" in raw) {
        try {
            return raw.toMillis();
        }
        catch {
            return fallback;
        }
    }
    if (typeof raw === "number" && Number.isFinite(raw))
        return raw;
    return fallback;
}
function str(d, key, fallback = "") {
    const v = d[key];
    return typeof v === "string" ? v : fallback;
}
function strOrNull(d, key) {
    const v = d[key];
    return typeof v === "string" && v.trim().length > 0 ? v : null;
}
function num(d, key, fallback = 0) {
    const v = d[key];
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}
function bool(d, key, fallback = false) {
    const v = d[key];
    return typeof v === "boolean" ? v : fallback;
}
exports.DEFAULT_PLANS = [
    {
        code: "FREE",
        name: "Free Plan",
        monthlyPriceMinor: 0,
        annualPriceMinor: 0,
        maxProducts: 20,
        maxBusinesses: 1,
        maxBranches: 1,
        maxStaff: 2,
        monthlyExportLimit: 5,
        featureBulkImport: false,
        featureQuotes: false,
        featureWholesale: false,
        featureStarterReports: false,
        featureCashShifts: false,
        featureAutoReorder: false,
        featureDeepAnalytics: false,
        featureBranchTransfers: false,
        featureAuditExport: false,
        featuresSummary: "Up to 20 products, 1 shop, 1 branch, 2 staff, 5 monthly PDF/Excel exports, accurate core POS & P&L"
    },
    {
        code: "STARTER",
        name: "Starter Plan",
        monthlyPriceMinor: 200_000,
        annualPriceMinor: 2_000_000,
        maxProducts: 500,
        maxBusinesses: 1,
        maxBranches: 2,
        maxStaff: 5,
        monthlyExportLimit: 50,
        featureBulkImport: true,
        featureQuotes: true,
        featureWholesale: true,
        featureStarterReports: true,
        featureCashShifts: false,
        featureAutoReorder: false,
        featureDeepAnalytics: false,
        featureBranchTransfers: false,
        featureAuditExport: false,
        featuresSummary: "500 products, 2 branches, 5 staff, 50 exports/mo, Bulk CSV import, Proforma Quotes, Wholesale pricing, Debt Aging & Expense/VAT reports"
    },
    {
        code: "PROFESSIONAL",
        name: "Professional Plan",
        monthlyPriceMinor: 500_000,
        annualPriceMinor: 5_000_000,
        maxProducts: -1,
        maxBusinesses: 3,
        maxBranches: 5,
        maxStaff: 20,
        monthlyExportLimit: -1,
        featureBulkImport: true,
        featureQuotes: true,
        featureWholesale: true,
        featureStarterReports: true,
        featureCashShifts: true,
        featureAutoReorder: true,
        featureDeepAnalytics: true,
        featureBranchTransfers: false,
        featureAuditExport: false,
        featuresSummary: "Unlimited products & exports, 3 shops, 5 branches, 20 staff, Cash Shift Z-Reports, Auto-Reorder, Margin/Dead-Stock & Staff analytics"
    },
    {
        code: "BUSINESS_PLUS",
        name: "Business Plus",
        monthlyPriceMinor: 1_000_000,
        annualPriceMinor: 10_000_000,
        maxProducts: -1,
        maxBusinesses: 10,
        maxBranches: -1,
        maxStaff: -1,
        monthlyExportLimit: -1,
        featureBulkImport: true,
        featureQuotes: true,
        featureWholesale: true,
        featureStarterReports: true,
        featureCashShifts: true,
        featureAutoReorder: true,
        featureDeepAnalytics: true,
        featureBranchTransfers: true,
        featureAuditExport: true,
        featuresSummary: "Up to 10 shops, unlimited branches/staff/exports, Per-Branch Stock Transfers, Branch P&L Comparison, Multi-Shop Executive & Audit Pack"
    }
];
function mapUserProfile(id, d) {
    return {
        id,
        userId: str(d, "userId", id),
        fullName: str(d, "fullName", "Business Owner"),
        email: str(d, "email"),
        phone: str(d, "phone"),
        avatarUri: strOrNull(d, "avatarUri"),
        emailVerified: bool(d, "emailVerified"),
        suspended: bool(d, "suspended"),
        lastLoginAt: d.lastLoginAt ? tsMillis(d.lastLoginAt) : null,
        lastSeenAt: d.lastSeenAt ? tsMillis(d.lastSeenAt) : null,
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapBusiness(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        name: str(d, "name", "Business"),
        category: str(d, "category", "General"),
        logoUri: strOrNull(d, "logoUri"),
        ownerName: str(d, "ownerName", "Owner"),
        phone: str(d, "phone"),
        email: str(d, "email"),
        address: str(d, "address"),
        country: str(d, "country", "Nigeria"),
        currencyCode: str(d, "currencyCode", "NGN"),
        openingDate: num(d, "openingDate", Date.now()),
        taxRatePercent: num(d, "taxRatePercent", 0),
        taxEnabled: bool(d, "taxEnabled", false),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapBranch(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        name: str(d, "name", "Main Branch"),
        address: str(d, "address"),
        phone: str(d, "phone"),
        defaultBranch: bool(d, "defaultBranch"),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapBusinessSettings(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        lowStockAlertEnabled: bool(d, "lowStockAlertEnabled", true),
        expiryAlertDays: num(d, "expiryAlertDays", 30),
        overdueDebtAlertEnabled: bool(d, "overdueDebtAlertEnabled", true),
        receiptFooter: str(d, "receiptFooter", "Thank you for your patronage!"),
        enableWholesalePricing: bool(d, "enableWholesalePricing", true),
        allowNegativeStock: bool(d, "allowNegativeStock", false),
        dailySalesTargetMinor: Math.max(0, Math.round(num(d, "dailySalesTargetMinor", 0))),
        monthlySalesTargetMinor: Math.max(0, Math.round(num(d, "monthlySalesTargetMinor", 0))),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapBusinessMember(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        userId: strOrNull(d, "userId"),
        staffName: str(d, "staffName"),
        staffEmail: str(d, "staffEmail"),
        staffPhone: str(d, "staffPhone"),
        roleCode: str(d, "roleCode", "CASHIER"),
        branchId: strOrNull(d, "branchId"),
        operatorPinHash: strOrNull(d, "operatorPinHash"),
        active: bool(d, "active", true),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapCategory(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        name: str(d, "name"),
        description: str(d, "description"),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapExpenseCategory(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        name: str(d, "name"),
        iconKey: str(d, "iconKey", "receipt"),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapProduct(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        branchId: str(d, "branchId"),
        categoryId: strOrNull(d, "categoryId"),
        categoryName: str(d, "categoryName", "General"),
        name: str(d, "name"),
        sku: str(d, "sku"),
        barcode: str(d, "barcode"),
        imageUri: strOrNull(d, "imageUri"),
        purchasePriceMinor: num(d, "purchasePriceMinor"),
        sellingPriceMinor: num(d, "sellingPriceMinor"),
        wholesalePriceMinor: num(d, "wholesalePriceMinor"),
        quantity: num(d, "quantity"),
        minStockLevel: num(d, "minStockLevel", 5),
        unit: str(d, "unit", "pcs"),
        expiryDate: typeof d.expiryDate === "number" ? d.expiryDate : null,
        archived: bool(d, "archived", false),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapStockMovement(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        branchId: str(d, "branchId"),
        productId: str(d, "productId"),
        productName: str(d, "productName"),
        movementType: str(d, "movementType"),
        quantityDelta: num(d, "quantityDelta"),
        quantityAfter: num(d, "quantityAfter"),
        unitCostMinor: num(d, "unitCostMinor"),
        reason: str(d, "reason"),
        referenceId: strOrNull(d, "referenceId"),
        performedBy: str(d, "performedBy", "Staff"),
        createdAt: tsMillis(d.createdAt)
    };
}
function mapSale(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        branchId: str(d, "branchId"),
        invoiceNumber: str(d, "invoiceNumber"),
        customerId: strOrNull(d, "customerId"),
        customerName: str(d, "customerName", "Walk-in Customer"),
        subtotalMinor: num(d, "subtotalMinor"),
        discountMinor: num(d, "discountMinor"),
        taxMinor: num(d, "taxMinor"),
        totalMinor: num(d, "totalMinor"),
        totalCostMinor: num(d, "totalCostMinor"),
        amountPaidMinor: num(d, "amountPaidMinor"),
        balanceDueMinor: num(d, "balanceDueMinor"),
        paymentMethod: str(d, "paymentMethod", "CASH"),
        status: str(d, "status", "COMPLETED"),
        notes: str(d, "notes"),
        cashierName: str(d, "cashierName", "Staff"),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapSaleItem(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        saleId: str(d, "saleId"),
        productId: str(d, "productId"),
        productName: str(d, "productName"),
        quantity: num(d, "quantity"),
        unitSellingPriceMinor: num(d, "unitSellingPriceMinor"),
        unitPurchaseCostMinor: num(d, "unitPurchaseCostMinor"),
        lineTotalMinor: num(d, "lineTotalMinor"),
        lineCostMinor: num(d, "lineCostMinor"),
        createdAt: tsMillis(d.createdAt)
    };
}
function mapSalePayment(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        saleId: str(d, "saleId"),
        paymentMethod: str(d, "paymentMethod", "CASH"),
        amountMinor: num(d, "amountMinor"),
        reference: str(d, "reference"),
        receivedBy: str(d, "receivedBy", "Staff"),
        createdAt: tsMillis(d.createdAt)
    };
}
function mapPurchase(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        branchId: str(d, "branchId"),
        supplierId: strOrNull(d, "supplierId"),
        supplierName: str(d, "supplierName"),
        invoiceNumber: str(d, "invoiceNumber"),
        subtotalMinor: num(d, "subtotalMinor"),
        discountMinor: num(d, "discountMinor"),
        taxMinor: num(d, "taxMinor"),
        totalMinor: num(d, "totalMinor"),
        amountPaidMinor: num(d, "amountPaidMinor"),
        balanceDueMinor: num(d, "balanceDueMinor"),
        status: str(d, "status", "CONFIRMED"),
        notes: str(d, "notes"),
        recordedBy: str(d, "recordedBy", "Staff"),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapPurchaseItem(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        purchaseId: str(d, "purchaseId"),
        productId: str(d, "productId"),
        productName: str(d, "productName"),
        quantity: num(d, "quantity"),
        unitPurchasePriceMinor: num(d, "unitPurchasePriceMinor"),
        lineTotalMinor: num(d, "lineTotalMinor"),
        createdAt: tsMillis(d.createdAt)
    };
}
function mapSupplier(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        name: str(d, "name"),
        contactPerson: str(d, "contactPerson"),
        phone: str(d, "phone"),
        email: str(d, "email"),
        address: str(d, "address"),
        notes: str(d, "notes"),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapSupplierPayment(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        supplierId: str(d, "supplierId"),
        purchaseId: strOrNull(d, "purchaseId"),
        amountMinor: num(d, "amountMinor"),
        paymentMethod: str(d, "paymentMethod", "CASH"),
        reference: str(d, "reference"),
        notes: str(d, "notes"),
        recordedBy: str(d, "recordedBy", "Staff"),
        createdAt: tsMillis(d.createdAt)
    };
}
function mapCustomer(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        fullName: str(d, "fullName"),
        phone: str(d, "phone"),
        address: str(d, "address"),
        email: str(d, "email"),
        notes: str(d, "notes"),
        registeredAt: num(d, "registeredAt", Date.now()),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapCustomerDebt(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        customerId: str(d, "customerId"),
        customerName: str(d, "customerName"),
        saleId: strOrNull(d, "saleId"),
        invoiceNumber: str(d, "invoiceNumber"),
        originalAmountMinor: num(d, "originalAmountMinor"),
        adjustmentsMinor: num(d, "adjustmentsMinor"),
        dueDate: typeof d.dueDate === "number" ? d.dueDate : null,
        notes: str(d, "notes"),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapDebtPayment(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        debtId: str(d, "debtId"),
        customerId: str(d, "customerId"),
        amountMinor: num(d, "amountMinor"),
        paymentMethod: str(d, "paymentMethod", "CASH"),
        receiptNumber: str(d, "receiptNumber"),
        notes: str(d, "notes"),
        recordedBy: str(d, "recordedBy", "Staff"),
        createdAt: tsMillis(d.createdAt)
    };
}
function mapExpense(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        branchId: str(d, "branchId"),
        title: str(d, "title"),
        categoryName: str(d, "categoryName", "Other"),
        amountMinor: num(d, "amountMinor"),
        description: str(d, "description"),
        paymentMethod: str(d, "paymentMethod", "CASH"),
        transactionDate: num(d, "transactionDate", Date.now()),
        receiptImageUri: strOrNull(d, "receiptImageUri"),
        recordedBy: str(d, "recordedBy", "Staff"),
        editHistoryJson: str(d, "editHistoryJson", "[]"),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapCashTransaction(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        branchId: str(d, "branchId"),
        direction: str(d, "direction", "INFLOW") === "OUTFLOW" ? "OUTFLOW" : "INFLOW",
        sourceType: str(d, "sourceType"),
        referenceId: str(d, "referenceId"),
        paymentMethod: str(d, "paymentMethod", "CASH"),
        amountMinor: num(d, "amountMinor"),
        description: str(d, "description"),
        createdAt: tsMillis(d.createdAt)
    };
}
function mapReturn(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        saleId: strOrNull(d, "saleId"),
        purchaseId: strOrNull(d, "purchaseId"),
        returnType: str(d, "returnType"),
        totalAmountMinor: num(d, "totalAmountMinor"),
        reason: str(d, "reason"),
        authorizedBy: str(d, "authorizedBy", "Owner"),
        createdAt: tsMillis(d.createdAt)
    };
}
function mapNotification(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        type: str(d, "type"),
        title: str(d, "title"),
        message: str(d, "message"),
        referenceId: strOrNull(d, "referenceId"),
        read: bool(d, "read", false),
        createdAt: tsMillis(d.createdAt)
    };
}
function mapAuditLog(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        actorName: str(d, "actorName"),
        actorRole: str(d, "actorRole"),
        action: str(d, "action"),
        entityType: str(d, "entityType"),
        entityId: str(d, "entityId"),
        details: str(d, "details"),
        createdAt: tsMillis(d.createdAt)
    };
}
function mapBranchTransfer(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        fromBranchId: str(d, "fromBranchId"),
        fromBranchName: str(d, "fromBranchName", "Main Branch"),
        toBranchId: str(d, "toBranchId"),
        toBranchName: str(d, "toBranchName", "Branch"),
        productId: str(d, "productId"),
        productName: str(d, "productName"),
        quantity: num(d, "quantity"),
        notes: str(d, "notes"),
        performedBy: str(d, "performedBy", "Staff"),
        createdAt: tsMillis(d.createdAt)
    };
}
function mapCashShift(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        branchId: str(d, "branchId"),
        operatorName: str(d, "operatorName") || str(d, "cashierName", "Staff"),
        status: str(d, "status", "OPEN") === "CLOSED" ? "CLOSED" : "OPEN",
        openingFloatMinor: num(d, "openingFloatMinor"),
        expectedCashMinor: num(d, "expectedCashMinor"),
        countedCashMinor: num(d, "countedCashMinor"),
        varianceMinor: num(d, "varianceMinor"),
        transferTotalMinor: num(d, "transferTotalMinor") || num(d, "transferSalesMinor"),
        cardTotalMinor: num(d, "cardTotalMinor") || num(d, "cardSalesMinor"),
        cashSalesMinor: num(d, "cashSalesMinor"),
        cashExpensesMinor: num(d, "cashExpensesMinor") || num(d, "cashOutflowsMinor"),
        notes: str(d, "notes"),
        openedAt: num(d, "openedAt", Date.now()),
        closedAt: typeof d.closedAt === "number" ? d.closedAt : null,
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapQuote(snap) {
    const d = snap.data();
    const rawStatus = str(d, "status", "SENT");
    const normalizedStatus = (rawStatus === "OPEN" ? "SENT" : rawStatus);
    return {
        id: snap.id,
        ownerUserId: str(d, "ownerUserId"),
        businessId: str(d, "businessId"),
        branchId: str(d, "branchId"),
        quoteNumber: str(d, "quoteNumber"),
        customerId: strOrNull(d, "customerId"),
        customerName: str(d, "customerName", "Walk-in Customer"),
        customerPhone: str(d, "customerPhone"),
        itemsSummaryJson: str(d, "itemsSummaryJson") || str(d, "itemsJson", "[]"),
        subtotalMinor: num(d, "subtotalMinor"),
        discountMinor: num(d, "discountMinor"),
        taxMinor: num(d, "taxMinor"),
        totalMinor: num(d, "totalMinor"),
        validUntil: num(d, "validUntil", Date.now() + 7 * 86_400_000),
        status: normalizedStatus,
        convertedSaleId: strOrNull(d, "convertedSaleId"),
        notes: str(d, "notes"),
        createdBy: str(d, "createdBy") || str(d, "createdByName", "Staff"),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapSubscriptionPlan(snap) {
    const d = snap.data();
    const code = str(d, "code", snap.id).toUpperCase();
    const fallback = exports.DEFAULT_PLANS.find((p) => p.code === code) ?? exports.DEFAULT_PLANS[0];
    return {
        code,
        name: str(d, "name", fallback.name),
        monthlyPriceMinor: num(d, "monthlyPriceMinor", fallback.monthlyPriceMinor),
        annualPriceMinor: num(d, "annualPriceMinor", fallback.annualPriceMinor),
        maxProducts: num(d, "maxProducts", fallback.maxProducts),
        maxBusinesses: num(d, "maxBusinesses", fallback.maxBusinesses),
        maxBranches: num(d, "maxBranches", fallback.maxBranches),
        maxStaff: num(d, "maxStaff", fallback.maxStaff),
        monthlyExportLimit: num(d, "monthlyExportLimit", fallback.monthlyExportLimit),
        featureBulkImport: bool(d, "featureBulkImport", Boolean(fallback.featureBulkImport)),
        featureQuotes: bool(d, "featureQuotes", Boolean(fallback.featureQuotes)),
        featureWholesale: bool(d, "featureWholesale", Boolean(fallback.featureWholesale)),
        featureStarterReports: bool(d, "featureStarterReports", Boolean(fallback.featureStarterReports)),
        featureCashShifts: bool(d, "featureCashShifts", Boolean(fallback.featureCashShifts)),
        featureAutoReorder: bool(d, "featureAutoReorder", Boolean(fallback.featureAutoReorder)),
        featureDeepAnalytics: bool(d, "featureDeepAnalytics", Boolean(fallback.featureDeepAnalytics)),
        featureBranchTransfers: bool(d, "featureBranchTransfers", Boolean(fallback.featureBranchTransfers)),
        featureAuditExport: bool(d, "featureAuditExport", Boolean(fallback.featureAuditExport)),
        featuresSummary: str(d, "featuresSummary", fallback.featuresSummary)
    };
}
function mapSubscription(snap, uid) {
    const d = snap.data();
    const now = Date.now();
    return {
        id: snap.id,
        userId: str(d, "userId", uid),
        planCode: str(d, "planCode", "FREE"),
        billingCycle: str(d, "billingCycle", "MONTHLY"),
        status: str(d, "status", "ACTIVE"),
        startedAt: num(d, "startedAt", now),
        renewsAt: num(d, "renewsAt", now + 365 * 86_400_000),
        graceEndsAt: typeof d.graceEndsAt === "number" ? d.graceEndsAt : null,
        updatedAt: tsMillis(d.updatedAt, now)
    };
}
function mapSubscriptionPayment(snap, uid) {
    const d = snap.data();
    return {
        id: snap.id,
        userId: str(d, "userId", uid),
        subscriptionId: str(d, "subscriptionId", uid),
        planCode: str(d, "planCode", "FREE"),
        billingCycle: str(d, "billingCycle", "MONTHLY"),
        amountMinor: num(d, "amountMinor"),
        provider: str(d, "provider", "PAYVESSEL"),
        reference: str(d, "reference"),
        trackingReference: strOrNull(d, "trackingReference"),
        virtualAccountNumber: strOrNull(d, "virtualAccountNumber"),
        virtualBankName: strOrNull(d, "virtualBankName"),
        virtualAccountName: strOrNull(d, "virtualAccountName"),
        accountExpiresAt: strOrNull(d, "accountExpiresAt"),
        verificationStatus: str(d, "verificationStatus", "PENDING_WEBHOOK"),
        createdAt: tsMillis(d.createdAt)
    };
}
function mapSupportTicket(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        userId: str(d, "userId"),
        businessId: strOrNull(d, "businessId"),
        userEmail: str(d, "userEmail"),
        subject: str(d, "subject"),
        message: str(d, "message"),
        priority: str(d, "priority", "NORMAL"),
        status: str(d, "status", "OPEN"),
        resolutionNotes: strOrNull(d, "resolutionNotes"),
        createdAt: tsMillis(d.createdAt),
        updatedAt: tsMillis(d.updatedAt)
    };
}
function mapAnnouncement(snap) {
    const d = snap.data();
    return {
        id: snap.id,
        title: str(d, "title"),
        body: str(d, "body"),
        targetPlan: str(d, "targetPlan", "ALL"),
        channel: str(d, "channel", "IN_APP"),
        createdAt: tsMillis(d.createdAt)
    };
}
