package com.example.data.remote

import com.example.data.local.entity.AuditLogEntity
import com.example.data.local.entity.BranchEntity
import com.example.data.local.entity.BranchTransferEntity
import com.example.data.local.entity.BusinessEntity
import com.example.data.local.entity.BusinessMemberEntity
import com.example.data.local.entity.BusinessSettingsEntity
import com.example.data.local.entity.CashShiftEntity
import com.example.data.local.entity.CashTransactionEntity
import com.example.data.local.entity.CategoryEntity
import com.example.data.local.entity.CustomerDebtEntity
import com.example.data.local.entity.CustomerEntity
import com.example.data.local.entity.DebtPaymentEntity
import com.example.data.local.entity.ExpenseCategoryEntity
import com.example.data.local.entity.ExpenseEntity
import com.example.data.local.entity.NotificationEntity
import com.example.data.local.entity.ProductEntity
import com.example.data.local.entity.PurchaseEntity
import com.example.data.local.entity.PurchaseItemEntity
import com.example.data.local.entity.QuoteEntity
import com.example.data.local.entity.ReturnEntity
import com.example.data.local.entity.SaleEntity
import com.example.data.local.entity.SaleItemEntity
import com.example.data.local.entity.SalePaymentEntity
import com.example.data.local.entity.StockMovementEntity
import com.example.data.local.entity.SubscriptionEntity
import com.example.data.local.entity.SubscriptionPaymentEntity
import com.example.data.local.entity.SubscriptionPlanEntity
import com.example.data.local.entity.SupplierEntity
import com.example.data.local.entity.SupplierPaymentEntity
import com.google.firebase.Timestamp
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.DocumentSnapshot.ServerTimestampBehavior

internal object FirestoreMappers {
    private fun DocumentSnapshot.tsMillis(field: String): Long? {
        val raw = get(field, ServerTimestampBehavior.ESTIMATE)
        return when (raw) {
            is Timestamp -> raw.toDate().time
            is Number -> raw.toLong()
            else -> null
        }
    }

    private fun DocumentSnapshot.str(field: String, fallback: String = ""): String =
        getString(field) ?: fallback

    private fun DocumentSnapshot.strOrNull(field: String): String? =
        getString(field)?.takeIf { it.isNotBlank() }

    private fun DocumentSnapshot.longVal(field: String, fallback: Long = 0L): Long =
        (get(field) as? Number)?.toLong() ?: fallback

    private fun DocumentSnapshot.intVal(field: String, fallback: Int = 0): Int =
        (get(field) as? Number)?.toInt() ?: fallback

    private fun DocumentSnapshot.doubleVal(field: String, fallback: Double = 0.0): Double =
        (get(field) as? Number)?.toDouble() ?: fallback

    private fun DocumentSnapshot.boolVal(field: String, fallback: Boolean = false): Boolean =
        getBoolean(field) ?: fallback

    fun toSubscriptionPlan(doc: DocumentSnapshot): SubscriptionPlanEntity? {
        val code = doc.strOrNull("code") ?: doc.id.takeIf { it.isNotBlank() } ?: return null
        val id = when (code) {
            "FREE" -> "plan_free"
            "STARTER" -> "plan_starter"
            "PROFESSIONAL" -> "plan_pro"
            "BUSINESS_PLUS" -> "plan_biz_plus"
            else -> "plan_${code.lowercase()}"
        }
        val defaults = com.example.core.security.SubscriptionEntitlements.defaultPlanQuotas(code)
        val capDefaults = com.example.core.security.SubscriptionEntitlements.defaultPlanCapabilities(code)
        return SubscriptionPlanEntity(
            id = id,
            code = code,
            name = doc.str("name", code),
            monthlyPriceMinor = doc.longVal("monthlyPriceMinor"),
            annualPriceMinor = doc.longVal("annualPriceMinor"),
            maxProducts = doc.intVal("maxProducts", defaults.maxProducts),
            maxBusinesses = doc.intVal("maxBusinesses", defaults.maxBusinesses),
            maxBranches = doc.intVal("maxBranches", defaults.maxBranches),
            maxStaff = doc.intVal("maxStaff", defaults.maxStaff),
            monthlyExportLimit = doc.intVal("monthlyExportLimit", defaults.monthlyExportLimit),
            featureBulkImport = doc.boolVal("featureBulkImport", capDefaults.featureBulkImport),
            featureQuotes = doc.boolVal("featureQuotes", capDefaults.featureQuotes),
            featureWholesale = doc.boolVal("featureWholesale", capDefaults.featureWholesale),
            featureStarterReports = doc.boolVal("featureStarterReports", capDefaults.featureStarterReports),
            featureCashShifts = doc.boolVal("featureCashShifts", capDefaults.featureCashShifts),
            featureAutoReorder = doc.boolVal("featureAutoReorder", capDefaults.featureAutoReorder),
            featureDeepAnalytics = doc.boolVal("featureDeepAnalytics", capDefaults.featureDeepAnalytics),
            featureBranchTransfers = doc.boolVal("featureBranchTransfers", capDefaults.featureBranchTransfers),
            featureAuditExport = doc.boolVal("featureAuditExport", capDefaults.featureAuditExport),
            featuresSummary = doc.str("featuresSummary")
        )
    }

    fun toSubscription(doc: DocumentSnapshot, fallbackUserId: String): SubscriptionEntity {
        val now = System.currentTimeMillis()
        return SubscriptionEntity(
            id = doc.id,
            userId = doc.str("userId", fallbackUserId),
            planCode = doc.str("planCode", "FREE"),
            billingCycle = doc.str("billingCycle", "MONTHLY"),
            status = doc.str("status", "ACTIVE"),
            startedAt = doc.longVal("startedAt", doc.tsMillis("createdAt") ?: now),
            renewsAt = doc.longVal("renewsAt", now + 365L * 86_400_000L),
            graceEndsAt = (doc.get("graceEndsAt") as? Number)?.toLong(),
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toSubscriptionPayment(doc: DocumentSnapshot, fallbackUserId: String): SubscriptionPaymentEntity {
        val now = System.currentTimeMillis()
        return SubscriptionPaymentEntity(
            id = doc.id,
            userId = doc.str("userId", fallbackUserId),
            subscriptionId = doc.str("subscriptionId"),
            planCode = doc.str("planCode", "FREE"),
            billingCycle = doc.str("billingCycle", "MONTHLY"),
            amountMinor = doc.longVal("amountMinor"),
            provider = doc.str("provider", "PAYVESSEL"),
            reference = doc.str("reference"),
            verificationStatus = doc.str("verificationStatus", "PENDING_WEBHOOK"),
            createdAt = doc.tsMillis("createdAt") ?: now
        )
    }

    fun toBusiness(doc: DocumentSnapshot, fallbackOwnerId: String): BusinessEntity {
        val now = System.currentTimeMillis()
        return BusinessEntity(
            id = doc.id,
            ownerUserId = doc.str("ownerUserId", fallbackOwnerId),
            name = doc.str("name"),
            category = doc.str("category", "General"),
            logoUri = doc.strOrNull("logoUri"),
            ownerName = doc.str("ownerName", "Owner"),
            phone = doc.str("phone"),
            email = doc.str("email"),
            address = doc.str("address"),
            country = doc.str("country", "Nigeria"),
            currencyCode = doc.str("currencyCode", "NGN"),
            openingDate = doc.longVal("openingDate", now),
            taxRatePercent = doc.doubleVal("taxRatePercent"),
            taxEnabled = doc.boolVal("taxEnabled"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toBranch(doc: DocumentSnapshot): BranchEntity {
        val now = System.currentTimeMillis()
        return BranchEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            name = doc.str("name", "Main Branch"),
            address = doc.str("address"),
            phone = doc.str("phone"),
            isDefault = doc.boolVal("defaultBranch"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toBusinessSettings(doc: DocumentSnapshot): BusinessSettingsEntity {
        val now = System.currentTimeMillis()
        return BusinessSettingsEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            lowStockAlertEnabled = doc.boolVal("lowStockAlertEnabled", true),
            expiryAlertDays = doc.intVal("expiryAlertDays", 30),
            overdueDebtAlertEnabled = doc.boolVal("overdueDebtAlertEnabled", true),
            receiptFooter = doc.str("receiptFooter", "Thank you for your patronage!"),
            enableWholesalePricing = doc.boolVal("enableWholesalePricing", true),
            allowNegativeStock = doc.boolVal("allowNegativeStock", false),
            dailySalesTargetMinor = doc.longVal("dailySalesTargetMinor", 0L).coerceAtLeast(0L),
            monthlySalesTargetMinor = doc.longVal("monthlySalesTargetMinor", 0L).coerceAtLeast(0L),
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toBusinessMember(doc: DocumentSnapshot): BusinessMemberEntity {
        val now = System.currentTimeMillis()
        return BusinessMemberEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            userId = doc.strOrNull("userId"),
            staffName = doc.str("staffName"),
            staffEmail = doc.str("staffEmail"),
            staffPhone = doc.str("staffPhone"),
            roleCode = doc.str("roleCode", "CASHIER"),
            branchId = doc.strOrNull("branchId"),
            pinCodeHash = doc.strOrNull("operatorPinHash") ?: doc.strOrNull("pinCodeHash"),
            isActive = doc.boolVal("active", true),
            createdAt = doc.tsMillis("createdAt") ?: now,
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toCategory(doc: DocumentSnapshot): CategoryEntity {
        val now = System.currentTimeMillis()
        return CategoryEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            name = doc.str("name"),
            description = doc.str("description"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toExpenseCategory(doc: DocumentSnapshot): ExpenseCategoryEntity =
        ExpenseCategoryEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            name = doc.str("name"),
            iconKey = doc.str("iconKey", "receipt")
        )

    fun toProduct(doc: DocumentSnapshot): ProductEntity {
        val now = System.currentTimeMillis()
        return ProductEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            branchId = doc.str("branchId"),
            categoryId = doc.strOrNull("categoryId"),
            categoryName = doc.str("categoryName", "General"),
            name = doc.str("name"),
            sku = doc.str("sku"),
            barcode = doc.str("barcode"),
            imageUri = doc.strOrNull("imageUri"),
            purchasePriceMinor = doc.longVal("purchasePriceMinor"),
            sellingPriceMinor = doc.longVal("sellingPriceMinor"),
            wholesalePriceMinor = doc.longVal("wholesalePriceMinor"),
            quantity = doc.doubleVal("quantity"),
            minStockLevel = doc.doubleVal("minStockLevel", 5.0),
            unit = doc.str("unit", "pcs"),
            expiryDate = (doc.get("expiryDate") as? Number)?.toLong(),
            isArchived = doc.boolVal("archived", false),
            createdAt = doc.tsMillis("createdAt") ?: now,
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toStockMovement(doc: DocumentSnapshot): StockMovementEntity {
        val now = System.currentTimeMillis()
        return StockMovementEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            branchId = doc.str("branchId"),
            productId = doc.str("productId"),
            productName = doc.str("productName"),
            movementType = doc.str("movementType"),
            quantityDelta = doc.doubleVal("quantityDelta"),
            quantityAfter = doc.doubleVal("quantityAfter"),
            unitCostMinor = doc.longVal("unitCostMinor"),
            reason = doc.str("reason"),
            referenceId = doc.strOrNull("referenceId"),
            performedBy = doc.str("performedBy", "Staff"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toSale(doc: DocumentSnapshot): SaleEntity {
        val now = System.currentTimeMillis()
        return SaleEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            branchId = doc.str("branchId"),
            invoiceNumber = doc.str("invoiceNumber"),
            customerId = doc.strOrNull("customerId"),
            customerName = doc.str("customerName", "Walk-in Customer"),
            subtotalMinor = doc.longVal("subtotalMinor"),
            discountMinor = doc.longVal("discountMinor"),
            taxMinor = doc.longVal("taxMinor"),
            totalMinor = doc.longVal("totalMinor"),
            totalCostMinor = doc.longVal("totalCostMinor"),
            amountPaidMinor = doc.longVal("amountPaidMinor"),
            balanceDueMinor = doc.longVal("balanceDueMinor"),
            paymentMethod = doc.str("paymentMethod", "CASH"),
            status = doc.str("status", "COMPLETED"),
            notes = doc.str("notes"),
            cashierName = doc.str("cashierName", "Staff"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toSaleItem(doc: DocumentSnapshot): SaleItemEntity {
        val now = System.currentTimeMillis()
        return SaleItemEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            saleId = doc.str("saleId"),
            productId = doc.str("productId"),
            productName = doc.str("productName"),
            quantity = doc.doubleVal("quantity"),
            unitSellingPriceMinor = doc.longVal("unitSellingPriceMinor"),
            unitPurchaseCostMinor = doc.longVal("unitPurchaseCostMinor"),
            lineTotalMinor = doc.longVal("lineTotalMinor"),
            lineCostMinor = doc.longVal("lineCostMinor"),
            createdAt = doc.tsMillis("createdAt") ?: now
        )
    }

    fun toSalePayment(doc: DocumentSnapshot): SalePaymentEntity {
        val now = System.currentTimeMillis()
        return SalePaymentEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            saleId = doc.str("saleId"),
            paymentMethod = doc.str("paymentMethod", "CASH"),
            amountMinor = doc.longVal("amountMinor"),
            reference = doc.str("reference"),
            receivedBy = doc.str("receivedBy", "Staff"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toPurchase(doc: DocumentSnapshot): PurchaseEntity {
        val now = System.currentTimeMillis()
        return PurchaseEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            branchId = doc.str("branchId"),
            supplierId = doc.strOrNull("supplierId"),
            supplierName = doc.str("supplierName"),
            invoiceNumber = doc.str("invoiceNumber"),
            subtotalMinor = doc.longVal("subtotalMinor"),
            discountMinor = doc.longVal("discountMinor"),
            taxMinor = doc.longVal("taxMinor"),
            totalMinor = doc.longVal("totalMinor"),
            amountPaidMinor = doc.longVal("amountPaidMinor"),
            balanceDueMinor = doc.longVal("balanceDueMinor"),
            status = doc.str("status", "CONFIRMED"),
            notes = doc.str("notes"),
            recordedBy = doc.str("recordedBy", "Staff"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toPurchaseItem(doc: DocumentSnapshot): PurchaseItemEntity {
        val now = System.currentTimeMillis()
        return PurchaseItemEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            purchaseId = doc.str("purchaseId"),
            productId = doc.str("productId"),
            productName = doc.str("productName"),
            quantity = doc.doubleVal("quantity"),
            unitPurchasePriceMinor = doc.longVal("unitPurchasePriceMinor"),
            lineTotalMinor = doc.longVal("lineTotalMinor"),
            createdAt = doc.tsMillis("createdAt") ?: now
        )
    }

    fun toSupplier(doc: DocumentSnapshot): SupplierEntity {
        val now = System.currentTimeMillis()
        return SupplierEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            name = doc.str("name"),
            contactPerson = doc.str("contactPerson"),
            phone = doc.str("phone"),
            email = doc.str("email"),
            address = doc.str("address"),
            notes = doc.str("notes"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toSupplierPayment(doc: DocumentSnapshot): SupplierPaymentEntity {
        val now = System.currentTimeMillis()
        return SupplierPaymentEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            supplierId = doc.str("supplierId"),
            purchaseId = doc.strOrNull("purchaseId"),
            amountMinor = doc.longVal("amountMinor"),
            paymentMethod = doc.str("paymentMethod", "CASH"),
            reference = doc.str("reference"),
            notes = doc.str("notes"),
            recordedBy = doc.str("recordedBy", "Staff"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toCustomer(doc: DocumentSnapshot): CustomerEntity {
        val now = System.currentTimeMillis()
        return CustomerEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            fullName = doc.str("fullName"),
            phone = doc.str("phone"),
            address = doc.str("address"),
            email = doc.str("email"),
            notes = doc.str("notes"),
            registeredAt = doc.longVal("registeredAt", now),
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toCustomerDebt(doc: DocumentSnapshot): CustomerDebtEntity {
        val now = System.currentTimeMillis()
        return CustomerDebtEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            customerId = doc.str("customerId"),
            customerName = doc.str("customerName"),
            saleId = doc.strOrNull("saleId"),
            invoiceNumber = doc.str("invoiceNumber"),
            originalAmountMinor = doc.longVal("originalAmountMinor"),
            adjustmentsMinor = doc.longVal("adjustmentsMinor"),
            dueDate = (doc.get("dueDate") as? Number)?.toLong(),
            notes = doc.str("notes"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toDebtPayment(doc: DocumentSnapshot): DebtPaymentEntity {
        val now = System.currentTimeMillis()
        return DebtPaymentEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            debtId = doc.str("debtId"),
            customerId = doc.str("customerId"),
            amountMinor = doc.longVal("amountMinor"),
            paymentMethod = doc.str("paymentMethod", "CASH"),
            receiptNumber = doc.str("receiptNumber"),
            notes = doc.str("notes"),
            recordedBy = doc.str("recordedBy", "Staff"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toExpense(doc: DocumentSnapshot): ExpenseEntity {
        val now = System.currentTimeMillis()
        return ExpenseEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            branchId = doc.str("branchId"),
            title = doc.str("title"),
            categoryName = doc.str("categoryName", "Other"),
            amountMinor = doc.longVal("amountMinor"),
            description = doc.str("description"),
            paymentMethod = doc.str("paymentMethod", "CASH"),
            transactionDate = doc.longVal("transactionDate", now),
            receiptImageUri = doc.strOrNull("receiptImageUri"),
            recordedBy = doc.str("recordedBy", "Staff"),
            editHistoryJson = doc.str("editHistoryJson", "[]"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toCashTransaction(doc: DocumentSnapshot): CashTransactionEntity {
        val now = System.currentTimeMillis()
        return CashTransactionEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            branchId = doc.str("branchId"),
            direction = doc.str("direction"),
            sourceType = doc.str("sourceType"),
            referenceId = doc.str("referenceId"),
            paymentMethod = doc.str("paymentMethod", "CASH"),
            amountMinor = doc.longVal("amountMinor"),
            description = doc.str("description"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toReturn(doc: DocumentSnapshot): ReturnEntity {
        val now = System.currentTimeMillis()
        return ReturnEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            saleId = doc.strOrNull("saleId"),
            purchaseId = doc.strOrNull("purchaseId"),
            returnType = doc.str("returnType"),
            totalAmountMinor = doc.longVal("totalAmountMinor"),
            reason = doc.str("reason"),
            authorizedBy = doc.str("authorizedBy", "Owner"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toNotification(doc: DocumentSnapshot): NotificationEntity {
        val now = System.currentTimeMillis()
        return NotificationEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            type = doc.str("type"),
            title = doc.str("title"),
            message = doc.str("message"),
            referenceId = doc.strOrNull("referenceId"),
            isRead = doc.boolVal("read", false),
            createdAt = doc.tsMillis("createdAt") ?: now
        )
    }

    fun toAuditLog(doc: DocumentSnapshot): AuditLogEntity {
        val now = System.currentTimeMillis()
        return AuditLogEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            actorName = doc.str("actorName"),
            actorRole = doc.str("actorRole"),
            action = doc.str("action"),
            entityType = doc.str("entityType"),
            entityId = doc.str("entityId"),
            details = doc.str("details"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toBranchTransfer(doc: DocumentSnapshot): BranchTransferEntity {
        val now = System.currentTimeMillis()
        return BranchTransferEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            fromBranchId = doc.str("fromBranchId"),
            fromBranchName = doc.str("fromBranchName"),
            toBranchId = doc.str("toBranchId"),
            toBranchName = doc.str("toBranchName"),
            productId = doc.str("productId"),
            productName = doc.str("productName"),
            quantity = doc.doubleVal("quantity"),
            notes = doc.str("notes"),
            performedBy = doc.str("performedBy", "Staff"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toCashShift(doc: DocumentSnapshot): CashShiftEntity {
        val now = System.currentTimeMillis()
        return CashShiftEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            branchId = doc.str("branchId"),
            operatorName = doc.str("operatorName").ifBlank { doc.str("cashierName", "Staff") },
            status = doc.str("status", "OPEN"),
            openingFloatMinor = doc.longVal("openingFloatMinor"),
            expectedCashMinor = doc.longVal("expectedCashMinor"),
            countedCashMinor = doc.longVal("countedCashMinor"),
            varianceMinor = doc.longVal("varianceMinor"),
            transferTotalMinor = if (doc.contains("transferTotalMinor")) doc.longVal("transferTotalMinor") else doc.longVal("transferSalesMinor"),
            cardTotalMinor = if (doc.contains("cardTotalMinor")) doc.longVal("cardTotalMinor") else doc.longVal("cardSalesMinor"),
            cashSalesMinor = doc.longVal("cashSalesMinor"),
            cashExpensesMinor = if (doc.contains("cashExpensesMinor")) doc.longVal("cashExpensesMinor") else doc.longVal("cashOutflowsMinor"),
            notes = doc.str("notes"),
            openedAt = doc.tsMillis("openedAt") ?: doc.tsMillis("createdAt") ?: now,
            closedAt = doc.tsMillis("closedAt"),
            createdAt = doc.tsMillis("createdAt") ?: now,
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }

    fun toQuote(doc: DocumentSnapshot): QuoteEntity {
        val now = System.currentTimeMillis()
        val rawStatus = doc.str("status", "SENT")
        val normalizedStatus = if (rawStatus == "OPEN") "SENT" else rawStatus
        return QuoteEntity(
            id = doc.id,
            businessId = doc.str("businessId"),
            branchId = doc.str("branchId"),
            quoteNumber = doc.str("quoteNumber", "QT-${doc.id.take(6).uppercase()}"),
            customerId = doc.strOrNull("customerId"),
            customerName = doc.str("customerName", "Walk-in Customer"),
            customerPhone = doc.str("customerPhone"),
            itemsSummaryJson = doc.str("itemsSummaryJson").ifBlank { doc.str("itemsJson", "[]") },
            subtotalMinor = doc.longVal("subtotalMinor"),
            discountMinor = doc.longVal("discountMinor"),
            taxMinor = doc.longVal("taxMinor"),
            totalMinor = doc.longVal("totalMinor"),
            validUntil = doc.tsMillis("validUntil") ?: (now + 7L * 86_400_000L),
            status = normalizedStatus,
            convertedSaleId = doc.strOrNull("convertedSaleId"),
            notes = doc.str("notes"),
            createdBy = doc.str("createdBy").ifBlank { doc.str("createdByName", "Staff") },
            createdAt = doc.tsMillis("createdAt") ?: now,
            updatedAt = doc.tsMillis("updatedAt") ?: now,
            syncStatus = "SYNCED"
        )
    }
}
