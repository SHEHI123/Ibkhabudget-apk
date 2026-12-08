package com.example.data.remote

import androidx.room.withTransaction
import com.example.data.local.IbKhaDatabase
import com.example.data.local.entity.AuditLogEntity
import com.example.data.local.entity.BranchEntity
import com.example.data.local.entity.BusinessEntity
import com.example.data.local.entity.BusinessMemberEntity
import com.example.data.local.entity.BusinessSettingsEntity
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
import com.example.data.local.entity.ReturnEntity
import com.example.data.local.entity.SaleEntity
import com.example.data.local.entity.SaleItemEntity
import com.example.data.local.entity.SalePaymentEntity
import com.example.data.local.entity.StockMovementEntity
import com.example.data.local.entity.SubscriptionEntity
import com.example.data.local.entity.SubscriptionPaymentEntity
import com.example.data.local.entity.SupplierEntity
import com.example.data.local.entity.SupplierPaymentEntity
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull

class SupabaseCloudRestore(
    private val db: IbKhaDatabase,
    private val syncClient: SupabaseSyncClient = SupabaseSyncClient()
) {
    private val authDao = db.authBusinessDao()
    private val invDao = db.inventorySalesDao()
    private val debtDao = db.debtFinanceDao()
    private val govDao = db.governanceSyncDao()

    suspend fun pullAllForUser(userId: String, accessToken: String): Result<Int> {
        if (!syncClient.isConfigured() || accessToken.isBlank()) {
            return Result.success(0)
        }
        var restored = 0
        return runCatching {
            val userRows = syncClient.fetchTableRows("users", "id=eq.$userId", accessToken).getOrNull()
            val userRow = userRows?.firstOrNull()?.jsonObject
            if (userRow != null) {
                val localUser = authDao.getUserById(userId)
                if (localUser != null) {
                    authDao.updateUser(
                        localUser.copy(
                            fullName = userRow.str("full_name", localUser.fullName),
                            phone = userRow.str("phone", localUser.phone),
                            avatarUri = userRow.strOrNull("avatar_uri") ?: localUser.avatarUri,
                            emailVerified = userRow.boolVal("email_verified", localUser.emailVerified),
                            updatedAt = userRow.timeVal("updated_at") ?: localUser.updatedAt,
                            syncStatus = "SYNCED"
                        )
                    )
                    restored++
                }
            }

            syncClient.fetchTableRows("subscriptions", "user_id=eq.$userId", accessToken).getOrNull()
                ?.firstOrNull()?.jsonObject?.let { row ->
                    govDao.insertSubscription(
                        SubscriptionEntity(
                            id = row.str("id"),
                            userId = row.str("user_id", userId),
                            planCode = row.str("plan_code", "FREE"),
                            billingCycle = row.str("billing_cycle", "MONTHLY"),
                            status = row.str("status", "ACTIVE"),
                            startedAt = row.timeVal("started_at") ?: System.currentTimeMillis(),
                            renewsAt = row.timeVal("renews_at") ?: (System.currentTimeMillis() + 30L * 86_400_000L),
                            graceEndsAt = row.timeVal("grace_ends_at"),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    restored++
                }

            syncClient.fetchTableRows("subscription_payments", "user_id=eq.$userId", accessToken).getOrNull()
                ?.forEach { elem ->
                    val row = elem.jsonObject
                    govDao.insertSubscriptionPayment(
                        SubscriptionPaymentEntity(
                            id = row.str("id"),
                            userId = row.str("user_id", userId),
                            subscriptionId = row.str("subscription_id"),
                            planCode = row.str("plan_code"),
                            billingCycle = row.str("billing_cycle", "MONTHLY"),
                            amountMinor = row.longVal("amount_minor"),
                            provider = row.str("provider", "PAYSTACK"),
                            reference = row.str("reference"),
                            verificationStatus = row.str("verification_status", "PENDING_WEBHOOK"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis()
                        )
                    )
                    restored++
                }

            val pendingBusinesses = govDao.getPendingRecordIdsForTable("businesses").toSet()
            val bizRows = syncClient.fetchTableRows("businesses", "", accessToken).getOrNull()
                ?: return@runCatching restored

            val businessIds = mutableListOf<String>()
            db.withTransaction {
                for (elem in bizRows) {
                    val row = elem.jsonObject
                    val bid = row.str("id")
                    if (bid.isBlank()) continue
                    businessIds.add(bid)
                    if (bid in pendingBusinesses) continue
                    authDao.insertBusiness(
                        BusinessEntity(
                            id = bid,
                            ownerUserId = row.str("owner_user_id", userId),
                            name = row.str("name"),
                            category = row.str("category", "General"),
                            logoUri = row.strOrNull("logo_uri"),
                            ownerName = row.str("owner_name", "Owner"),
                            phone = row.str("phone"),
                            email = row.str("email"),
                            address = row.str("address"),
                            country = row.str("country", "Nigeria"),
                            currencyCode = row.str("currency_code", "NGN"),
                            openingDate = row.timeVal("opening_date") ?: System.currentTimeMillis(),
                            taxRatePercent = row.doubleVal("tax_rate_percent"),
                            taxEnabled = row.boolVal("tax_enabled"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    restored++
                }
            }

            for (bid in businessIds) {
                restored += pullBusinessData(bid, accessToken)
            }
            restored
        }
    }

    private suspend fun pullBusinessData(businessId: String, accessToken: String): Int {
        var count = 0
        val pendingBranches = govDao.getPendingRecordIdsForTable("branches").toSet()
        val pendingSettings = govDao.getPendingRecordIdsForTable("business_settings").toSet()
        val pendingMembers = govDao.getPendingRecordIdsForTable("business_members").toSet()
        val pendingCats = govDao.getPendingRecordIdsForTable("categories").toSet()
        val pendingExpCats = govDao.getPendingRecordIdsForTable("expense_categories").toSet()
        val pendingProducts = govDao.getPendingRecordIdsForTable("products").toSet()
        val pendingCustomers = govDao.getPendingRecordIdsForTable("customers").toSet()
        val pendingSuppliers = govDao.getPendingRecordIdsForTable("suppliers").toSet()
        val pendingSales = govDao.getPendingRecordIdsForTable("sales").toSet()
        val pendingPurchases = govDao.getPendingRecordIdsForTable("purchases").toSet()
        val pendingDebts = govDao.getPendingRecordIdsForTable("customer_debts").toSet()
        val pendingExpenses = govDao.getPendingRecordIdsForTable("expenses").toSet()

        val filter = "business_id=eq.$businessId"

        val branches = syncClient.fetchTableRows("branches", filter, accessToken).getOrNull()
        val settings = syncClient.fetchTableRows("business_settings", filter, accessToken).getOrNull()
        val members = syncClient.fetchTableRows("business_members", filter, accessToken).getOrNull()
        val categories = syncClient.fetchTableRows("categories", filter, accessToken).getOrNull()
        val expenseCategories = syncClient.fetchTableRows("expense_categories", filter, accessToken).getOrNull()
        val products = syncClient.fetchTableRows("products", filter, accessToken).getOrNull()
        val customers = syncClient.fetchTableRows("customers", filter, accessToken).getOrNull()
        val suppliers = syncClient.fetchTableRows("suppliers", filter, accessToken).getOrNull()
        val sales = syncClient.fetchTableRows("sales", filter, accessToken).getOrNull()
        val saleItems = syncClient.fetchTableRows("sale_items", filter, accessToken).getOrNull()
        val salePayments = syncClient.fetchTableRows("sale_payments", filter, accessToken).getOrNull()
        val purchases = syncClient.fetchTableRows("purchases", filter, accessToken).getOrNull()
        val purchaseItems = syncClient.fetchTableRows("purchase_items", filter, accessToken).getOrNull()
        val supplierPayments = syncClient.fetchTableRows("supplier_payments", filter, accessToken).getOrNull()
        val debts = syncClient.fetchTableRows("customer_debts", filter, accessToken).getOrNull()
        val debtPayments = syncClient.fetchTableRows("debt_payments", filter, accessToken).getOrNull()
        val movements = syncClient.fetchTableRows("stock_movements", filter, accessToken).getOrNull()
        val expenses = syncClient.fetchTableRows("expenses", filter, accessToken).getOrNull()
        val cashTx = syncClient.fetchTableRows("cash_transactions", filter, accessToken).getOrNull()
        val returns = syncClient.fetchTableRows("returns", filter, accessToken).getOrNull()
        val notifications = syncClient.fetchTableRows("notifications", filter, accessToken).getOrNull()
        val audits = syncClient.fetchTableRows("audit_logs", filter, accessToken).getOrNull()

        db.withTransaction {
            branches?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank() && id !in pendingBranches) {
                    authDao.insertBranch(
                        BranchEntity(
                            id = id,
                            businessId = businessId,
                            name = row.str("name", "Main Branch"),
                            address = row.str("address"),
                            phone = row.str("phone"),
                            isDefault = row.boolVal("is_default"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            settings?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank() && id !in pendingSettings) {
                    authDao.insertBusinessSettings(
                        BusinessSettingsEntity(
                            id = id,
                            businessId = businessId,
                            lowStockAlertEnabled = row.boolVal("low_stock_alert_enabled", true),
                            expiryAlertDays = row.intVal("expiry_alert_days", 30),
                            overdueDebtAlertEnabled = row.boolVal("overdue_debt_alert_enabled", true),
                            receiptFooter = row.str("receipt_footer", "Thank you for your patronage!"),
                            enableWholesalePricing = row.boolVal("enable_wholesale_pricing", true),
                            allowNegativeStock = row.boolVal("allow_negative_stock", false),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            members?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank() && id !in pendingMembers) {
                    authDao.insertMember(
                        BusinessMemberEntity(
                            id = id,
                            businessId = businessId,
                            userId = row.strOrNull("user_id"),
                            staffName = row.str("staff_name"),
                            staffEmail = row.str("staff_email"),
                            staffPhone = row.str("staff_phone"),
                            roleCode = row.str("role_code", "STAFF"),
                            branchId = row.strOrNull("branch_id"),
                            isActive = row.boolVal("is_active", true),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            categories?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank() && id !in pendingCats) {
                    invDao.insertCategory(
                        CategoryEntity(
                            id = id,
                            businessId = businessId,
                            name = row.str("name"),
                            description = row.str("description"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            val expCatEntities = expenseCategories?.mapNotNull { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isBlank() || id in pendingExpCats) null else ExpenseCategoryEntity(
                    id = id,
                    businessId = businessId,
                    name = row.str("name"),
                    iconKey = row.str("icon_key", "receipt")
                )
            }.orEmpty()
            if (expCatEntities.isNotEmpty()) {
                debtDao.insertExpenseCategories(expCatEntities)
                count += expCatEntities.size
            }
            products?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank() && id !in pendingProducts) {
                    invDao.insertProduct(
                        ProductEntity(
                            id = id,
                            businessId = businessId,
                            branchId = row.str("branch_id"),
                            categoryId = row.strOrNull("category_id"),
                            categoryName = row.str("category_name", "General"),
                            name = row.str("name"),
                            sku = row.str("sku"),
                            barcode = row.str("barcode"),
                            imageUri = row.strOrNull("image_uri"),
                            purchasePriceMinor = row.longVal("purchase_price_minor"),
                            sellingPriceMinor = row.longVal("selling_price_minor"),
                            wholesalePriceMinor = row.longVal("wholesale_price_minor"),
                            quantity = row.doubleVal("quantity"),
                            minStockLevel = row.doubleVal("min_stock_level", 5.0),
                            unit = row.str("unit", "pcs"),
                            expiryDate = row.timeVal("expiry_date"),
                            isArchived = row.boolVal("is_archived"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            customers?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank() && id !in pendingCustomers) {
                    debtDao.insertCustomer(
                        CustomerEntity(
                            id = id,
                            businessId = businessId,
                            fullName = row.str("full_name"),
                            phone = row.str("phone"),
                            address = row.str("address"),
                            email = row.str("email"),
                            notes = row.str("notes"),
                            registeredAt = row.timeVal("registered_at") ?: System.currentTimeMillis(),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            suppliers?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank() && id !in pendingSuppliers) {
                    debtDao.insertSupplier(
                        SupplierEntity(
                            id = id,
                            businessId = businessId,
                            name = row.str("name"),
                            contactPerson = row.str("contact_person"),
                            phone = row.str("phone"),
                            email = row.str("email"),
                            address = row.str("address"),
                            notes = row.str("notes"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            sales?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank() && id !in pendingSales) {
                    invDao.insertSale(
                        SaleEntity(
                            id = id,
                            businessId = businessId,
                            branchId = row.str("branch_id"),
                            invoiceNumber = row.str("invoice_number"),
                            customerId = row.strOrNull("customer_id"),
                            customerName = row.str("customer_name", "Walk-in Customer"),
                            subtotalMinor = row.longVal("subtotal_minor"),
                            discountMinor = row.longVal("discount_minor"),
                            taxMinor = row.longVal("tax_minor"),
                            totalMinor = row.longVal("total_minor"),
                            totalCostMinor = row.longVal("total_cost_minor"),
                            amountPaidMinor = row.longVal("amount_paid_minor"),
                            balanceDueMinor = row.longVal("balance_due_minor"),
                            paymentMethod = row.str("payment_method", "CASH"),
                            status = row.str("status", "COMPLETED"),
                            notes = row.str("notes"),
                            cashierName = row.str("cashier_name", "Staff"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            val sItems = saleItems?.mapNotNull { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isBlank()) null else SaleItemEntity(
                    id = id,
                    businessId = businessId,
                    saleId = row.str("sale_id"),
                    productId = row.str("product_id"),
                    productName = row.str("product_name"),
                    quantity = row.doubleVal("quantity"),
                    unitSellingPriceMinor = row.longVal("unit_selling_price_minor"),
                    unitPurchaseCostMinor = row.longVal("unit_purchase_cost_minor"),
                    lineTotalMinor = row.longVal("line_total_minor"),
                    lineCostMinor = row.longVal("line_cost_minor"),
                    createdAt = row.timeVal("created_at") ?: System.currentTimeMillis()
                )
            }.orEmpty()
            if (sItems.isNotEmpty()) {
                invDao.insertSaleItems(sItems)
                count += sItems.size
            }
            salePayments?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank()) {
                    invDao.insertSalePayment(
                        SalePaymentEntity(
                            id = id,
                            businessId = businessId,
                            saleId = row.str("sale_id"),
                            paymentMethod = row.str("payment_method", "CASH"),
                            amountMinor = row.longVal("amount_minor"),
                            reference = row.str("reference"),
                            receivedBy = row.str("received_by", "Staff"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            purchases?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank() && id !in pendingPurchases) {
                    debtDao.insertPurchase(
                        PurchaseEntity(
                            id = id,
                            businessId = businessId,
                            branchId = row.str("branch_id"),
                            supplierId = row.strOrNull("supplier_id"),
                            supplierName = row.str("supplier_name"),
                            invoiceNumber = row.str("invoice_number"),
                            subtotalMinor = row.longVal("subtotal_minor"),
                            discountMinor = row.longVal("discount_minor"),
                            taxMinor = row.longVal("tax_minor"),
                            totalMinor = row.longVal("total_minor"),
                            amountPaidMinor = row.longVal("amount_paid_minor"),
                            balanceDueMinor = row.longVal("balance_due_minor"),
                            status = row.str("status", "CONFIRMED"),
                            notes = row.str("notes"),
                            recordedBy = row.str("recorded_by", "Staff"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            val pItems = purchaseItems?.mapNotNull { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isBlank()) null else PurchaseItemEntity(
                    id = id,
                    businessId = businessId,
                    purchaseId = row.str("purchase_id"),
                    productId = row.str("product_id"),
                    productName = row.str("product_name"),
                    quantity = row.doubleVal("quantity"),
                    unitPurchasePriceMinor = row.longVal("unit_purchase_price_minor"),
                    lineTotalMinor = row.longVal("line_total_minor"),
                    createdAt = row.timeVal("created_at") ?: System.currentTimeMillis()
                )
            }.orEmpty()
            if (pItems.isNotEmpty()) {
                debtDao.insertPurchaseItems(pItems)
                count += pItems.size
            }
            supplierPayments?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank()) {
                    debtDao.insertSupplierPayment(
                        SupplierPaymentEntity(
                            id = id,
                            businessId = businessId,
                            supplierId = row.str("supplier_id"),
                            purchaseId = row.strOrNull("purchase_id"),
                            amountMinor = row.longVal("amount_minor"),
                            paymentMethod = row.str("payment_method", "CASH"),
                            reference = row.str("reference"),
                            notes = row.str("notes"),
                            recordedBy = row.str("recorded_by", "Staff"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            debts?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank() && id !in pendingDebts) {
                    debtDao.insertCustomerDebt(
                        CustomerDebtEntity(
                            id = id,
                            businessId = businessId,
                            customerId = row.str("customer_id"),
                            customerName = row.str("customer_name"),
                            saleId = row.strOrNull("sale_id"),
                            invoiceNumber = row.str("invoice_number"),
                            originalAmountMinor = row.longVal("original_amount_minor"),
                            adjustmentsMinor = row.longVal("adjustments_minor"),
                            dueDate = row.timeVal("due_date"),
                            notes = row.str("notes"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            debtPayments?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank()) {
                    debtDao.insertDebtPayment(
                        DebtPaymentEntity(
                            id = id,
                            businessId = businessId,
                            debtId = row.str("debt_id"),
                            customerId = row.str("customer_id"),
                            amountMinor = row.longVal("amount_minor"),
                            paymentMethod = row.str("payment_method", "CASH"),
                            receiptNumber = row.str("receipt_number"),
                            notes = row.str("notes"),
                            recordedBy = row.str("recorded_by", "Staff"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            movements?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank()) {
                    invDao.insertStockMovement(
                        StockMovementEntity(
                            id = id,
                            businessId = businessId,
                            branchId = row.str("branch_id"),
                            productId = row.str("product_id"),
                            productName = row.str("product_name"),
                            movementType = row.str("movement_type"),
                            quantityDelta = row.doubleVal("quantity_delta"),
                            quantityAfter = row.doubleVal("quantity_after"),
                            unitCostMinor = row.longVal("unit_cost_minor"),
                            reason = row.str("reason"),
                            referenceId = row.strOrNull("reference_id"),
                            performedBy = row.str("performed_by", "Staff"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            expenses?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank() && id !in pendingExpenses) {
                    val hist = row["edit_history"]?.takeIf { it !is JsonNull }?.toString() ?: "[]"
                    debtDao.insertExpense(
                        ExpenseEntity(
                            id = id,
                            businessId = businessId,
                            branchId = row.str("branch_id"),
                            title = row.str("title"),
                            categoryName = row.str("category_name", "Other"),
                            amountMinor = row.longVal("amount_minor"),
                            description = row.str("description"),
                            paymentMethod = row.str("payment_method", "CASH"),
                            transactionDate = row.timeVal("transaction_date") ?: System.currentTimeMillis(),
                            receiptImageUri = row.strOrNull("receipt_image_uri"),
                            recordedBy = row.str("recorded_by", "Staff"),
                            editHistoryJson = hist,
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            updatedAt = row.timeVal("updated_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            cashTx?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank()) {
                    debtDao.insertCashTransaction(
                        CashTransactionEntity(
                            id = id,
                            businessId = businessId,
                            branchId = row.str("branch_id"),
                            direction = row.str("direction"),
                            sourceType = row.str("source_type"),
                            referenceId = row.str("reference_id"),
                            paymentMethod = row.str("payment_method", "CASH"),
                            amountMinor = row.longVal("amount_minor"),
                            description = row.str("description"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            returns?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank()) {
                    invDao.insertReturn(
                        ReturnEntity(
                            id = id,
                            businessId = businessId,
                            saleId = row.strOrNull("sale_id"),
                            purchaseId = row.strOrNull("purchase_id"),
                            returnType = row.str("return_type"),
                            totalAmountMinor = row.longVal("total_amount_minor"),
                            reason = row.str("reason"),
                            authorizedBy = row.str("authorized_by", "Owner"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
            notifications?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank()) {
                    govDao.insertNotification(
                        NotificationEntity(
                            id = id,
                            businessId = businessId,
                            type = row.str("type"),
                            title = row.str("title"),
                            message = row.str("message"),
                            referenceId = row.strOrNull("reference_id"),
                            isRead = row.boolVal("is_read"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis()
                        )
                    )
                    count++
                }
            }
            audits?.forEach { elem ->
                val row = elem.jsonObject
                val id = row.str("id")
                if (id.isNotBlank()) {
                    govDao.insertAuditLog(
                        AuditLogEntity(
                            id = id,
                            businessId = businessId,
                            actorName = row.str("actor_name"),
                            actorRole = row.str("actor_role"),
                            action = row.str("action"),
                            entityType = row.str("entity_type"),
                            entityId = row.str("entity_id"),
                            details = row.str("details"),
                            createdAt = row.timeVal("created_at") ?: System.currentTimeMillis(),
                            syncStatus = "SYNCED"
                        )
                    )
                    count++
                }
            }
        }
        return count
    }

    private fun JsonObject.str(key: String, fallback: String = ""): String {
        val el = this[key] ?: return fallback
        if (el is JsonNull) return fallback
        return (el as? JsonPrimitive)?.content ?: fallback
    }

    private fun JsonObject.strOrNull(key: String): String? {
        val el = this[key] ?: return null
        if (el is JsonNull) return null
        return (el as? JsonPrimitive)?.content?.takeIf { it.isNotBlank() }
    }

    private fun JsonObject.longVal(key: String, fallback: Long = 0L): Long {
        val el = this[key] ?: return fallback
        if (el is JsonNull) return fallback
        val prim = el as? JsonPrimitive ?: return fallback
        return prim.longOrNull ?: prim.content.toLongOrNull() ?: fallback
    }

    private fun JsonObject.intVal(key: String, fallback: Int = 0): Int {
        val el = this[key] ?: return fallback
        if (el is JsonNull) return fallback
        val prim = el as? JsonPrimitive ?: return fallback
        return prim.intOrNull ?: prim.content.toIntOrNull() ?: fallback
    }

    private fun JsonObject.doubleVal(key: String, fallback: Double = 0.0): Double {
        val el = this[key] ?: return fallback
        if (el is JsonNull) return fallback
        val prim = el as? JsonPrimitive ?: return fallback
        return prim.doubleOrNull ?: prim.content.toDoubleOrNull() ?: fallback
    }

    private fun JsonObject.boolVal(key: String, fallback: Boolean = false): Boolean {
        val el = this[key] ?: return fallback
        if (el is JsonNull) return fallback
        val prim = el as? JsonPrimitive ?: return fallback
        return prim.booleanOrNull ?: (prim.content == "true")
    }

    private fun JsonObject.timeVal(key: String): Long? =
        SupabaseSyncClient.parseIsoMillis(strOrNull(key))
}
