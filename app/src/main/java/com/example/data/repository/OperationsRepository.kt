package com.example.data.repository

import androidx.room.withTransaction
import com.example.core.finance.FinanceEngine
import com.example.core.security.SecurityUtils
import com.example.data.local.IbKhaDatabase
import com.example.data.local.entity.AuditLogEntity
import com.example.data.local.entity.BranchTransferEntity
import com.example.data.local.entity.CashShiftEntity
import com.example.data.local.entity.CashTransactionEntity
import com.example.data.local.entity.CategoryEntity
import com.example.data.local.entity.CustomerDebtEntity
import com.example.data.local.entity.CustomerEntity
import com.example.data.local.entity.DebtPaymentEntity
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
import com.example.data.local.entity.SupplierEntity
import com.example.data.local.entity.SupplierPaymentEntity
import com.example.data.local.entity.SyncQueueEntity
import com.example.data.local.entity.ExpenseCategoryEntity
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

data class BulkCsvProductRow(
    val name: String,
    val categoryName: String = "General",
    val sku: String = "",
    val barcode: String = "",
    val purchasePriceMinor: Long = 0L,
    val sellingPriceMinor: Long = 0L,
    val wholesalePriceMinor: Long = 0L,
    val quantity: Double = 0.0,
    val minStockLevel: Double = 5.0,
    val unit: String = "pcs"
)

data class CartLineRequest(
    val productId: String,
    val quantity: Double,
    val unitPriceMinor: Long
)

data class PurchaseLineRequest(
    val productId: String,
    val quantity: Double,
    val unitPurchasePriceMinor: Long
)

class OperationsRepository(
    private val db: IbKhaDatabase,
    private val onScheduleSync: () -> Unit = {},
    private val onTransactionNotification: (title: String, message: String, referenceId: String) -> Unit = { _, _, _ -> }
) {
    private val authDao = db.authBusinessDao()
    private val invDao = db.inventorySalesDao()
    private val debtDao = db.debtFinanceDao()
    private val govDao = db.governanceSyncDao()
    private var lastSyncTs = 0L

    private fun nextSyncTs(): Long = synchronized(this) {
        lastSyncTs = maxOf(System.currentTimeMillis(), lastSyncTs + 1L)
        lastSyncTs
    }

    // --- INVENTORY & CATEGORIES ---

    suspend fun createCategory(businessId: String, name: String, description: String = ""): Result<CategoryEntity> {
        if (name.isBlank()) return Result.failure(IllegalArgumentException("Category name is required"))
        val cat = CategoryEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            name = name.trim(),
            description = description.trim()
        )
        db.withTransaction {
            invDao.insertCategory(cat)
            enqueueSync(businessId, "categories", cat.id, "UPSERT", buildJsonObject {
                put("businessId", businessId)
                put("name", cat.name)
                put("description", cat.description)
            }.toString())
        }
        onScheduleSync()
        return Result.success(cat)
    }

    suspend fun deleteCategory(businessId: String, categoryId: String) {
        db.withTransaction {
            invDao.deleteCategory(categoryId, businessId)
            enqueueSync(businessId, "categories", categoryId, "DELETE", buildJsonObject {
                put("businessId", businessId)
            }.toString())
        }
        onScheduleSync()
    }

    suspend fun addProduct(
        userId: String,
        businessId: String,
        branchId: String,
        name: String,
        categoryName: String,
        sku: String,
        barcode: String,
        purchasePriceMinor: Long,
        sellingPriceMinor: Long,
        wholesalePriceMinor: Long,
        initialQuantity: Double,
        minStockLevel: Double,
        unit: String,
        expiryDate: Long?,
        imageUri: String?,
        performedBy: String
    ): Result<ProductEntity> {
        if (name.isBlank()) return Result.failure(IllegalArgumentException("Product name is required"))
        if (sellingPriceMinor < 0L || purchasePriceMinor < 0L) {
            return Result.failure(IllegalArgumentException("Prices cannot be negative"))
        }

        val ownerUserId = authDao.getBusiness(businessId)?.ownerUserId?.takeIf { it.isNotBlank() } ?: userId
        val sub = govDao.getSubscriptionForUser(ownerUserId)
        val plans = govDao.getSubscriptionPlansOnce()
        val ent = com.example.core.security.SubscriptionEntitlements.resolveEffectiveEntitlements(sub, plans)
        val maxProducts = com.example.core.security.SubscriptionEntitlements.toMaxLimitOrUnlimited(ent.limits.maxProducts)
        val currentCount = invDao.countActiveProducts(businessId)
        if (currentCount >= maxProducts) {
            val msg = if (ent.downgradedToFree) {
                "Your ${ent.rawPlanCode} plan expired and reverted to Free limits ($maxProducts products). Renew your subscription to add more."
            } else {
                "Plan limit ($maxProducts products) reached for ${ent.effectivePlan.name}. Upgrade to add more products."
            }
            return Result.failure(IllegalStateException(msg))
        }

        val now = System.currentTimeMillis()
        val product = ProductEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            branchId = branchId,
            categoryName = categoryName.ifBlank { "General" },
            name = name.trim(),
            sku = sku.trim().ifBlank { SecurityUtils.generateSku() },
            barcode = barcode.trim(),
            imageUri = imageUri,
            purchasePriceMinor = purchasePriceMinor,
            sellingPriceMinor = sellingPriceMinor,
            wholesalePriceMinor = wholesalePriceMinor,
            quantity = initialQuantity.coerceAtLeast(0.0),
            minStockLevel = minStockLevel.coerceAtLeast(0.0),
            unit = unit.ifBlank { "pcs" },
            expiryDate = expiryDate,
            createdAt = now,
            updatedAt = now
        )

        db.withTransaction {
            invDao.insertProduct(product)
            enqueueSync(businessId, "products", product.id, "UPSERT", productJson(product))
            if (product.quantity > 0.0) {
                val openingMove = StockMovementEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    branchId = branchId,
                    productId = product.id,
                    productName = product.name,
                    movementType = "OPENING_STOCK",
                    quantityDelta = product.quantity,
                    quantityAfter = product.quantity,
                    unitCostMinor = product.purchasePriceMinor,
                    reason = "Initial opening stock",
                    performedBy = performedBy,
                    createdAt = now
                )
                invDao.insertStockMovement(openingMove)
                enqueueSync(businessId, "stock_movements", openingMove.id, "UPSERT", stockMovementJson(openingMove))
            }
            checkAndNotifyStockLevel(product)
        }
        onScheduleSync()
        return Result.success(product)
    }

    suspend fun updateProductMetadata(
        businessId: String,
        productId: String,
        name: String,
        categoryName: String,
        barcode: String,
        purchasePriceMinor: Long,
        sellingPriceMinor: Long,
        wholesalePriceMinor: Long,
        minStockLevel: Double,
        unit: String,
        expiryDate: Long?,
        imageUri: String?,
        performedBy: String,
        clearImage: Boolean = false
    ): Result<Unit> {
        val existing = invDao.getProductById(productId, businessId)
            ?: return Result.failure(IllegalStateException("Product not found"))
        val now = System.currentTimeMillis()
        val updated = existing.copy(
            name = name.trim().ifBlank { existing.name },
            categoryName = categoryName.ifBlank { existing.categoryName },
            barcode = barcode.trim(),
            purchasePriceMinor = purchasePriceMinor,
            sellingPriceMinor = sellingPriceMinor,
            wholesalePriceMinor = wholesalePriceMinor,
            minStockLevel = minStockLevel,
            unit = unit.ifBlank { existing.unit },
            expiryDate = expiryDate,
            imageUri = if (clearImage) null else (imageUri ?: existing.imageUri),
            updatedAt = now,
            syncStatus = "PENDING"
        )
        val audit = AuditLogEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            actorName = performedBy,
            actorRole = "STAFF",
            action = "PRODUCT_UPDATED",
            entityType = "products",
            entityId = productId,
            details = "Updated metadata/pricing for ${updated.name}",
            createdAt = now
        )
        db.withTransaction {
            invDao.updateProduct(updated)
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "products", productId, "UPSERT", productJson(updated))
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))
        }
        onScheduleSync()
        return Result.success(Unit)
    }

    suspend fun archiveProduct(businessId: String, productId: String, archive: Boolean, actorName: String) {
        val existing = invDao.getProductById(productId, businessId) ?: return
        val now = System.currentTimeMillis()
        val updated = existing.copy(isArchived = archive, updatedAt = now, syncStatus = "PENDING")
        val audit = AuditLogEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            actorName = actorName,
            actorRole = "STAFF",
            action = if (archive) "PRODUCT_ARCHIVED" else "PRODUCT_RESTORED",
            entityType = "products",
            entityId = productId,
            details = "${if (archive) "Archived" else "Restored"} ${existing.name}",
            createdAt = now
        )
        db.withTransaction {
            invDao.updateProduct(updated)
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "products", productId, "UPSERT", productJson(updated))
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))
        }
        onScheduleSync()
    }

    suspend fun adjustStock(
        businessId: String,
        branchId: String,
        productId: String,
        movementType: String,
        quantityDelta: Double,
        reason: String,
        performedBy: String,
        destinationBranchName: String? = null
    ): Result<Unit> {
        if (reason.isBlank()) return Result.failure(IllegalArgumentException("Adjustment reason is required"))
        val product = invDao.getProductById(productId, businessId)
            ?: return Result.failure(IllegalStateException("Product not found"))
        val settings = authDao.getBusinessSettings(businessId)
        val allowNegative = settings?.allowNegativeStock ?: false

        val newQty = product.quantity + quantityDelta
        if (!allowNegative && newQty < 0.0) {
            return Result.failure(IllegalStateException("Insufficient stock (${product.quantity} ${product.unit} available)"))
        }

        val now = System.currentTimeMillis()
        val updated = product.copy(quantity = newQty, updatedAt = now, syncStatus = "PENDING")
        val fullReason = if (!destinationBranchName.isNullOrBlank()) "$reason (Branch: $destinationBranchName)" else reason

        db.withTransaction {
            invDao.updateProduct(updated)
            val mov = StockMovementEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                branchId = branchId,
                productId = productId,
                productName = product.name,
                movementType = movementType,
                quantityDelta = quantityDelta,
                quantityAfter = newQty,
                unitCostMinor = product.purchasePriceMinor,
                reason = fullReason.trim(),
                performedBy = performedBy,
                createdAt = now
            )
            invDao.insertStockMovement(mov)
            checkAndNotifyStockLevel(updated)
            val audit = AuditLogEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                actorName = performedBy,
                actorRole = "STAFF",
                action = "STOCK_$movementType",
                entityType = "stock_movements",
                entityId = mov.id,
                details = "${product.name}: ${if (quantityDelta >= 0) "+" else ""}$quantityDelta ($fullReason)",
                createdAt = now
            )
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "products", updated.id, "UPSERT", productJson(updated))
            enqueueSync(businessId, "stock_movements", mov.id, "UPSERT", stockMovementJson(mov))
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))
        }
        onScheduleSync()
        return Result.success(Unit)
    }

    data class StockCountAdjustment(
        val productId: String,
        val countedQuantity: Double
    )

    suspend fun applyBatchStockCount(
        businessId: String,
        branchId: String,
        adjustments: List<StockCountAdjustment>,
        reason: String,
        performedBy: String
    ): Result<Int> {
        val cleanReason = reason.trim().ifBlank { "Physical shelf count audit" }.take(300)
        val now = System.currentTimeMillis()
        var adjustedCount = 0
        var lastMovId = businessId

        db.withTransaction {
            adjustments.forEach { adj ->
                if (adj.countedQuantity < 0.0 || !adj.countedQuantity.isFinite()) return@forEach
                val product = invDao.getProductById(adj.productId, businessId) ?: return@forEach
                val normalizedCount = kotlin.math.round(adj.countedQuantity * 1000.0) / 1000.0
                val delta = kotlin.math.round((normalizedCount - product.quantity) * 1000.0) / 1000.0
                if (kotlin.math.abs(delta) <= 0.0001) return@forEach

                val updated = product.copy(
                    quantity = normalizedCount,
                    updatedAt = now,
                    syncStatus = "PENDING"
                )
                invDao.updateProduct(updated)

                val mov = StockMovementEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    branchId = product.branchId.ifBlank { branchId },
                    productId = product.id,
                    productName = product.name,
                    movementType = "AUDIT_COUNT",
                    quantityDelta = delta,
                    quantityAfter = normalizedCount,
                    unitCostMinor = product.purchasePriceMinor,
                    reason = cleanReason,
                    performedBy = performedBy,
                    createdAt = now
                )
                invDao.insertStockMovement(mov)
                checkAndNotifyStockLevel(updated)

                enqueueSync(businessId, "products", updated.id, "UPSERT", productJson(updated))
                enqueueSync(businessId, "stock_movements", mov.id, "UPSERT", stockMovementJson(mov))
                lastMovId = mov.id
                adjustedCount++
            }

            if (adjustedCount > 0) {
                val audit = AuditLogEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    actorName = performedBy,
                    actorRole = "STAFF",
                    action = "STOCK_AUDIT_COUNT",
                    entityType = "stock_movements",
                    entityId = lastMovId,
                    details = "Physical stock count adjusted $adjustedCount product(s): $cleanReason".take(500),
                    createdAt = now
                )
                govDao.insertAuditLog(audit)
                enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))
            }
        }

        if (adjustedCount == 0) {
            return Result.failure(IllegalArgumentException("No stock quantities changed."))
        }
        onScheduleSync()
        return Result.success(adjustedCount)
    }

    // --- SALES & POS ---

    suspend fun completeSale(
        businessId: String,
        branchId: String,
        lines: List<CartLineRequest>,
        discountMinor: Long,
        taxRatePercent: Double,
        customerId: String?,
        customerName: String,
        paymentMethod: String,
        amountPaidMinor: Long,
        dueDateMillis: Long?,
        notes: String,
        cashierName: String
    ): Result<SaleEntity> {
        if (lines.isEmpty()) return Result.failure(IllegalArgumentException("Cart is empty"))

        val settings = authDao.getBusinessSettings(businessId)
        val allowNegative = settings?.allowNegativeStock ?: false
        val now = System.currentTimeMillis()
        val saleId = SecurityUtils.newUuid()
        val invoiceNo = SecurityUtils.generateInvoiceNumber("INV")

        var subtotal = 0L
        var totalCost = 0L
        val productsToUpdate = mutableListOf<Pair<ProductEntity, Double>>()
        val saleItems = mutableListOf<SaleItemEntity>()

        for (line in lines) {
            val product = invDao.getProductById(line.productId, businessId)
                ?: return Result.failure(IllegalStateException("Product no longer exists"))
            if (!allowNegative && product.quantity < line.quantity) {
                return Result.failure(IllegalStateException("Insufficient stock for ${product.name} (${product.quantity} available)"))
            }
            val lineTotal = FinanceEngine.computeLineTotalMinor(line.unitPriceMinor, line.quantity)
            val lineCost = FinanceEngine.computeLineTotalMinor(product.purchasePriceMinor, line.quantity)
            subtotal += lineTotal
            totalCost += lineCost

            saleItems.add(
                SaleItemEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    saleId = saleId,
                    productId = product.id,
                    productName = product.name,
                    quantity = line.quantity,
                    unitSellingPriceMinor = line.unitPriceMinor,
                    unitPurchaseCostMinor = product.purchasePriceMinor,
                    lineTotalMinor = lineTotal,
                    lineCostMinor = lineCost,
                    createdAt = now
                )
            )
            productsToUpdate.add(product to line.quantity)
        }

        val safeDiscount = discountMinor.coerceIn(0L, subtotal)
        val taxable = (subtotal - safeDiscount).coerceAtLeast(0L)
        val taxMinor = FinanceEngine.computeTaxMinor(taxable, taxRatePercent)
        val totalMinor = taxable + taxMinor

        val effectivePaid = when (paymentMethod) {
            "CREDIT" -> 0L
            else -> amountPaidMinor.coerceIn(0L, totalMinor)
        }
        val balanceDue = (totalMinor - effectivePaid).coerceAtLeast(0L)
        val status = when {
            balanceDue == 0L -> "COMPLETED"
            effectivePaid == 0L -> "CREDIT"
            else -> "PARTIAL"
        }

        if (balanceDue > 0L && customerId.isNullOrBlank()) {
            return Result.failure(IllegalArgumentException("Select a customer for credit or partial-payment sales"))
        }

        val sale = SaleEntity(
            id = saleId,
            businessId = businessId,
            branchId = branchId,
            invoiceNumber = invoiceNo,
            customerId = customerId,
            customerName = customerName.ifBlank { "Walk-in Customer" },
            subtotalMinor = subtotal,
            discountMinor = safeDiscount,
            taxMinor = taxMinor,
            totalMinor = totalMinor,
            totalCostMinor = totalCost,
            amountPaidMinor = effectivePaid,
            balanceDueMinor = balanceDue,
            paymentMethod = paymentMethod,
            status = status,
            notes = notes.trim(),
            cashierName = cashierName,
            createdAt = now,
            updatedAt = now
        )

        db.withTransaction {
            invDao.insertSale(sale)
            invDao.insertSaleItems(saleItems)

            enqueueSync(businessId, "sales", saleId, "UPSERT", buildJsonObject {
                put("businessId", businessId)
                put("branchId", branchId)
                put("invoiceNumber", invoiceNo)
                if (!customerId.isNullOrBlank()) put("customerId", customerId)
                put("customerName", sale.customerName)
                put("subtotalMinor", subtotal)
                put("discountMinor", safeDiscount)
                put("taxMinor", taxMinor)
                put("totalMinor", totalMinor)
                put("totalCostMinor", totalCost)
                put("amountPaidMinor", effectivePaid)
                put("balanceDueMinor", balanceDue)
                put("paymentMethod", paymentMethod)
                put("status", status)
                put("notes", sale.notes)
                put("cashierName", cashierName)
            }.toString())

            saleItems.forEach { item ->
                enqueueSync(businessId, "sale_items", item.id, "UPSERT", buildJsonObject {
                    put("businessId", businessId)
                    put("saleId", saleId)
                    put("productId", item.productId)
                    put("productName", item.productName)
                    put("quantity", item.quantity)
                    put("unitSellingPriceMinor", item.unitSellingPriceMinor)
                    put("unitPurchaseCostMinor", item.unitPurchaseCostMinor)
                    put("lineTotalMinor", item.lineTotalMinor)
                    put("lineCostMinor", item.lineCostMinor)
                }.toString())
            }

            for ((product, qtySold) in productsToUpdate) {
                val newQty = product.quantity - qtySold
                val updatedProduct = product.copy(quantity = newQty, updatedAt = now, syncStatus = "PENDING")
                invDao.updateProduct(updatedProduct)
                enqueueSync(businessId, "products", updatedProduct.id, "UPSERT", productJson(updatedProduct))

                val mov = StockMovementEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    branchId = branchId,
                    productId = product.id,
                    productName = product.name,
                    movementType = "SALE",
                    quantityDelta = -qtySold,
                    quantityAfter = newQty,
                    unitCostMinor = product.purchasePriceMinor,
                    reason = "Sale $invoiceNo",
                    referenceId = saleId,
                    performedBy = cashierName,
                    createdAt = now
                )
                invDao.insertStockMovement(mov)
                enqueueSync(businessId, "stock_movements", mov.id, "UPSERT", stockMovementJson(mov))
                checkAndNotifyStockLevel(updatedProduct)
            }

            if (effectivePaid > 0L) {
                val payMethod = if (paymentMethod == "CREDIT") "CASH" else paymentMethod
                val salePay = SalePaymentEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    saleId = saleId,
                    paymentMethod = payMethod,
                    amountMinor = effectivePaid,
                    reference = invoiceNo,
                    receivedBy = cashierName,
                    createdAt = now
                )
                invDao.insertSalePayment(salePay)
                enqueueSync(businessId, "sale_payments", salePay.id, "UPSERT", buildJsonObject {
                    put("businessId", businessId)
                    put("saleId", saleId)
                    put("paymentMethod", salePay.paymentMethod)
                    put("amountMinor", salePay.amountMinor)
                    put("reference", salePay.reference)
                    put("receivedBy", salePay.receivedBy)
                }.toString())

                val cashTx = CashTransactionEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    branchId = branchId,
                    direction = "INFLOW",
                    sourceType = "SALE_PAYMENT",
                    referenceId = saleId,
                    paymentMethod = payMethod,
                    amountMinor = effectivePaid,
                    description = "Sale $invoiceNo (${sale.customerName})",
                    createdAt = now
                )
                debtDao.insertCashTransaction(cashTx)
                enqueueSync(businessId, "cash_transactions", cashTx.id, "UPSERT", cashTxJson(cashTx))
            }

            if (balanceDue > 0L && !customerId.isNullOrBlank()) {
                val debt = CustomerDebtEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    customerId = customerId,
                    customerName = sale.customerName,
                    saleId = saleId,
                    invoiceNumber = invoiceNo,
                    originalAmountMinor = balanceDue,
                    dueDate = dueDateMillis ?: (now + 14L * 24 * 60 * 60 * 1000),
                    notes = "Credit balance from $invoiceNo",
                    createdAt = now,
                    updatedAt = now
                )
                debtDao.insertCustomerDebt(debt)
                enqueueSync(businessId, "customer_debts", debt.id, "UPSERT", customerDebtJson(debt))
            }

            val audit = AuditLogEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                actorName = cashierName,
                actorRole = "STAFF",
                action = "SALE_COMPLETED",
                entityType = "sales",
                entityId = saleId,
                details = "Invoice $invoiceNo • Total ${sale.totalMinor} minor • $paymentMethod",
                createdAt = now
            )
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))

            val currency = authDao.getBusiness(businessId)?.currencyCode ?: "NGN"
            emitTransactionNotification(
                businessId = businessId,
                type = "TRANSACTION_SALE",
                title = "Sale Completed: $invoiceNo",
                message = "${sale.customerName} • ${FinanceEngine.formatMoney(totalMinor, currency)} via $paymentMethod (${sale.status})",
                referenceId = saleId
            )
        }
        val currency = authDao.getBusiness(businessId)?.currencyCode ?: "NGN"
        onTransactionNotification(
            "Sale Completed: $invoiceNo",
            "${sale.customerName} • ${FinanceEngine.formatMoney(totalMinor, currency)} ($paymentMethod)",
            saleId
        )
        onScheduleSync()
        return Result.success(sale)
    }

    suspend fun reverseSale(
        businessId: String,
        saleId: String,
        reason: String,
        authorizedBy: String
    ): Result<Unit> {
        val sale = invDao.getSaleById(saleId, businessId)
            ?: return Result.failure(IllegalStateException("Sale not found"))
        if (sale.status == "REVERSED") {
            return Result.failure(IllegalStateException("Sale has already been reversed"))
        }
        val items = invDao.getSaleItems(saleId, businessId)
        val now = System.currentTimeMillis()

        db.withTransaction {
            val reversedSale = sale.copy(status = "REVERSED", updatedAt = now, syncStatus = "PENDING")
            invDao.updateSale(reversedSale)
            enqueueSync(businessId, "sales", saleId, "UPSERT", buildJsonObject {
                put("businessId", businessId)
                put("branchId", sale.branchId)
                put("invoiceNumber", sale.invoiceNumber)
                if (!sale.customerId.isNullOrBlank()) put("customerId", sale.customerId)
                put("customerName", sale.customerName)
                put("subtotalMinor", sale.subtotalMinor)
                put("discountMinor", sale.discountMinor)
                put("taxMinor", sale.taxMinor)
                put("totalMinor", sale.totalMinor)
                put("totalCostMinor", sale.totalCostMinor)
                put("amountPaidMinor", sale.amountPaidMinor)
                put("balanceDueMinor", sale.balanceDueMinor)
                put("paymentMethod", sale.paymentMethod)
                put("status", "REVERSED")
                put("notes", sale.notes)
                put("cashierName", sale.cashierName)
            }.toString())

            val ret = ReturnEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                saleId = saleId,
                returnType = "SALE_REVERSAL",
                totalAmountMinor = sale.totalMinor,
                reason = reason.ifBlank { "Authorized sale reversal" },
                authorizedBy = authorizedBy,
                createdAt = now
            )
            invDao.insertReturn(ret)
            enqueueSync(businessId, "returns", ret.id, "UPSERT", buildJsonObject {
                put("businessId", businessId)
                put("saleId", saleId)
                put("returnType", ret.returnType)
                put("totalAmountMinor", ret.totalAmountMinor)
                put("reason", ret.reason)
                put("authorizedBy", ret.authorizedBy)
            }.toString())

            for (item in items) {
                val product = invDao.getProductById(item.productId, businessId)
                if (product != null) {
                    val restoredQty = product.quantity + item.quantity
                    val updatedProduct = product.copy(quantity = restoredQty, updatedAt = now, syncStatus = "PENDING")
                    invDao.updateProduct(updatedProduct)
                    enqueueSync(businessId, "products", updatedProduct.id, "UPSERT", productJson(updatedProduct))

                    val mov = StockMovementEntity(
                        id = SecurityUtils.newUuid(),
                        businessId = businessId,
                        branchId = sale.branchId,
                        productId = product.id,
                        productName = product.name,
                        movementType = "REVERSAL",
                        quantityDelta = item.quantity,
                        quantityAfter = restoredQty,
                        unitCostMinor = item.unitPurchaseCostMinor,
                        reason = "Reversal of ${sale.invoiceNumber}: $reason",
                        referenceId = saleId,
                        performedBy = authorizedBy,
                        createdAt = now
                    )
                    invDao.insertStockMovement(mov)
                    enqueueSync(businessId, "stock_movements", mov.id, "UPSERT", stockMovementJson(mov))
                }
            }
            if (sale.amountPaidMinor > 0L) {
                val refundTx = CashTransactionEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    branchId = sale.branchId,
                    direction = "OUTFLOW",
                    sourceType = "REFUND",
                    referenceId = saleId,
                    paymentMethod = sale.paymentMethod,
                    amountMinor = sale.amountPaidMinor,
                    description = "Refund for reversed ${sale.invoiceNumber}",
                    createdAt = now
                )
                debtDao.insertCashTransaction(refundTx)
                enqueueSync(businessId, "cash_transactions", refundTx.id, "UPSERT", cashTxJson(refundTx))
            }
            val linkedDebt = debtDao.getCustomerDebtBySaleId(saleId, businessId)
            if (linkedDebt != null) {
                val paidOnDebt = debtDao.getTotalPaidForDebt(linkedDebt.id, businessId)
                val exactAdjustment = (linkedDebt.originalAmountMinor - paidOnDebt).coerceAtLeast(0L)
                val updatedDebt = linkedDebt.copy(
                    adjustmentsMinor = exactAdjustment,
                    notes = "${linkedDebt.notes} [Reversed]",
                    updatedAt = now,
                    syncStatus = "PENDING"
                )
                debtDao.updateCustomerDebt(updatedDebt)
                enqueueSync(businessId, "customer_debts", updatedDebt.id, "UPSERT", customerDebtJson(updatedDebt))
            }
            val audit = AuditLogEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                actorName = authorizedBy,
                actorRole = "OWNER",
                action = "SALE_REVERSED",
                entityType = "sales",
                entityId = saleId,
                details = "Reversed ${sale.invoiceNumber}: $reason",
                createdAt = now
            )
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))

            val currency = authDao.getBusiness(businessId)?.currencyCode ?: "NGN"
            emitTransactionNotification(
                businessId = businessId,
                type = "TRANSACTION_REVERSAL",
                title = "Sale Reversed: ${sale.invoiceNumber}",
                message = "Refunded ${FinanceEngine.formatMoney(sale.totalMinor, currency)} • By $authorizedBy",
                referenceId = saleId
            )
        }
        val currency = authDao.getBusiness(businessId)?.currencyCode ?: "NGN"
        onTransactionNotification(
            "Sale Reversed: ${sale.invoiceNumber}",
            "Refunded ${FinanceEngine.formatMoney(sale.totalMinor, currency)} by $authorizedBy",
            saleId
        )
        onScheduleSync()
        return Result.success(Unit)
    }

    // --- PURCHASES & SUPPLIERS ---

    suspend fun createSupplier(
        businessId: String,
        name: String,
        contactPerson: String,
        phone: String,
        email: String,
        address: String,
        notes: String
    ): Result<SupplierEntity> {
        if (name.isBlank()) return Result.failure(IllegalArgumentException("Supplier name is required"))
        val supplier = SupplierEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            name = name.trim(),
            contactPerson = contactPerson.trim(),
            phone = phone.trim(),
            email = email.trim(),
            address = address.trim(),
            notes = notes.trim()
        )
        db.withTransaction {
            debtDao.insertSupplier(supplier)
            enqueueSync(businessId, "suppliers", supplier.id, "UPSERT", buildJsonObject {
                put("businessId", businessId)
                put("name", supplier.name)
                put("contactPerson", supplier.contactPerson)
                put("phone", supplier.phone)
                put("email", supplier.email)
                put("address", supplier.address)
                put("notes", supplier.notes)
            }.toString())
        }
        onScheduleSync()
        return Result.success(supplier)
    }

    suspend fun completePurchase(
        businessId: String,
        branchId: String,
        supplierId: String?,
        supplierName: String,
        lines: List<PurchaseLineRequest>,
        discountMinor: Long,
        taxMinor: Long,
        amountPaidMinor: Long,
        paymentMethod: String,
        notes: String,
        recordedBy: String
    ): Result<PurchaseEntity> {
        if (lines.isEmpty()) return Result.failure(IllegalArgumentException("Add at least one product to purchase"))
        val now = System.currentTimeMillis()
        val purchaseId = SecurityUtils.newUuid()
        val invoiceNo = SecurityUtils.generateInvoiceNumber("PO")

        var subtotal = 0L
        val items = mutableListOf<PurchaseItemEntity>()
        val updates = mutableListOf<Pair<ProductEntity, PurchaseLineRequest>>()

        for (line in lines) {
            val product = invDao.getProductById(line.productId, businessId)
                ?: return Result.failure(IllegalStateException("Product not found"))
            val lineTotal = FinanceEngine.computeLineTotalMinor(line.unitPurchasePriceMinor, line.quantity)
            subtotal += lineTotal
            items.add(
                PurchaseItemEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    purchaseId = purchaseId,
                    productId = product.id,
                    productName = product.name,
                    quantity = line.quantity,
                    unitPurchasePriceMinor = line.unitPurchasePriceMinor,
                    lineTotalMinor = lineTotal,
                    createdAt = now
                )
            )
            updates.add(product to line)
        }

        val totalMinor = (subtotal - discountMinor + taxMinor).coerceAtLeast(0L)
        val paid = amountPaidMinor.coerceIn(0L, totalMinor)
        val balanceDue = (totalMinor - paid).coerceAtLeast(0L)
        val status = when {
            balanceDue == 0L -> "CONFIRMED"
            paid == 0L -> "CREDIT"
            else -> "PARTIAL"
        }

        val purchase = PurchaseEntity(
            id = purchaseId,
            businessId = businessId,
            branchId = branchId,
            supplierId = supplierId,
            supplierName = supplierName.ifBlank { "General Supplier" },
            invoiceNumber = invoiceNo,
            subtotalMinor = subtotal,
            discountMinor = discountMinor,
            taxMinor = taxMinor,
            totalMinor = totalMinor,
            amountPaidMinor = paid,
            balanceDueMinor = balanceDue,
            status = status,
            notes = notes.trim(),
            recordedBy = recordedBy,
            createdAt = now,
            updatedAt = now
        )

        db.withTransaction {
            debtDao.insertPurchase(purchase)
            debtDao.insertPurchaseItems(items)
            enqueueSync(businessId, "purchases", purchaseId, "UPSERT", purchaseJson(purchase))
            items.forEach { item ->
                enqueueSync(businessId, "purchase_items", item.id, "UPSERT", buildJsonObject {
                    put("businessId", businessId)
                    put("purchaseId", purchaseId)
                    put("productId", item.productId)
                    put("productName", item.productName)
                    put("quantity", item.quantity)
                    put("unitPurchasePriceMinor", item.unitPurchasePriceMinor)
                    put("lineTotalMinor", item.lineTotalMinor)
                }.toString())
            }
            for ((product, line) in updates) {
                val newQty = product.quantity + line.quantity
                val updatedProduct = product.copy(
                    quantity = newQty,
                    purchasePriceMinor = if (line.unitPurchasePriceMinor > 0L) line.unitPurchasePriceMinor else product.purchasePriceMinor,
                    updatedAt = now,
                    syncStatus = "PENDING"
                )
                invDao.updateProduct(updatedProduct)
                enqueueSync(businessId, "products", updatedProduct.id, "UPSERT", productJson(updatedProduct))

                val mov = StockMovementEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    branchId = branchId,
                    productId = product.id,
                    productName = product.name,
                    movementType = "PURCHASE",
                    quantityDelta = line.quantity,
                    quantityAfter = newQty,
                    unitCostMinor = line.unitPurchasePriceMinor,
                    reason = "Purchase $invoiceNo from ${purchase.supplierName}",
                    referenceId = purchaseId,
                    performedBy = recordedBy,
                    createdAt = now
                )
                invDao.insertStockMovement(mov)
                enqueueSync(businessId, "stock_movements", mov.id, "UPSERT", stockMovementJson(mov))
            }
            if (paid > 0L) {
                if (!supplierId.isNullOrBlank()) {
                    val supPay = SupplierPaymentEntity(
                        id = SecurityUtils.newUuid(),
                        businessId = businessId,
                        supplierId = supplierId,
                        purchaseId = purchaseId,
                        amountMinor = paid,
                        paymentMethod = paymentMethod,
                        reference = invoiceNo,
                        notes = "Initial payment on $invoiceNo",
                        recordedBy = recordedBy,
                        createdAt = now
                    )
                    debtDao.insertSupplierPayment(supPay)
                    enqueueSync(businessId, "supplier_payments", supPay.id, "UPSERT", buildJsonObject {
                        put("businessId", businessId)
                        put("supplierId", supplierId)
                        put("purchaseId", purchaseId)
                        put("amountMinor", paid)
                        put("paymentMethod", paymentMethod)
                        put("reference", invoiceNo)
                        put("notes", supPay.notes)
                        put("recordedBy", recordedBy)
                    }.toString())
                }
                val cashTx = CashTransactionEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    branchId = branchId,
                    direction = "OUTFLOW",
                    sourceType = "SUPPLIER_PAYMENT",
                    referenceId = purchaseId,
                    paymentMethod = paymentMethod,
                    amountMinor = paid,
                    description = "Purchase $invoiceNo (${purchase.supplierName})",
                    createdAt = now
                )
                debtDao.insertCashTransaction(cashTx)
                enqueueSync(businessId, "cash_transactions", cashTx.id, "UPSERT", cashTxJson(cashTx))
            }
            val audit = AuditLogEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                actorName = recordedBy,
                actorRole = "STAFF",
                action = "PURCHASE_CONFIRMED",
                entityType = "purchases",
                entityId = purchaseId,
                details = "PO $invoiceNo • ${purchase.supplierName}",
                createdAt = now
            )
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))

            val currency = authDao.getBusiness(businessId)?.currencyCode ?: "NGN"
            emitTransactionNotification(
                businessId = businessId,
                type = "TRANSACTION_PURCHASE",
                title = "Purchase Recorded: $invoiceNo",
                message = "${purchase.supplierName} • ${FinanceEngine.formatMoney(totalMinor, currency)} ($status)",
                referenceId = purchaseId
            )
        }
        val currency = authDao.getBusiness(businessId)?.currencyCode ?: "NGN"
        onTransactionNotification(
            "Purchase Recorded: $invoiceNo",
            "${purchase.supplierName} • ${FinanceEngine.formatMoney(totalMinor, currency)} ($status)",
            purchaseId
        )
        onScheduleSync()
        return Result.success(purchase)
    }

    suspend fun recordSupplierPayment(
        businessId: String,
        branchId: String,
        supplierId: String,
        purchaseId: String?,
        amountMinor: Long,
        paymentMethod: String,
        notes: String,
        recordedBy: String
    ): Result<Unit> {
        if (amountMinor <= 0L) return Result.failure(IllegalArgumentException("Amount must be greater than zero"))
        val now = System.currentTimeMillis()
        val ref = SecurityUtils.generateInvoiceNumber("SPAY")
        val payId = SecurityUtils.newUuid()
        db.withTransaction {
            val payment = SupplierPaymentEntity(
                id = payId,
                businessId = businessId,
                supplierId = supplierId,
                purchaseId = purchaseId,
                amountMinor = amountMinor,
                paymentMethod = paymentMethod,
                reference = ref,
                notes = notes.trim(),
                recordedBy = recordedBy,
                createdAt = now
            )
            debtDao.insertSupplierPayment(payment)
            if (!purchaseId.isNullOrBlank()) {
                val po = debtDao.getPurchaseById(purchaseId, businessId)
                if (po != null && po.status != "RETURNED") {
                    val newPaid = (po.amountPaidMinor + amountMinor).coerceAtMost(po.totalMinor)
                    val newBalance = (po.totalMinor - newPaid).coerceAtLeast(0L)
                    val newStatus = when {
                        newBalance == 0L -> "CONFIRMED"
                        newPaid == 0L -> "CREDIT"
                        else -> "PARTIAL"
                    }
                    val updatedPo = po.copy(
                        amountPaidMinor = newPaid,
                        balanceDueMinor = newBalance,
                        status = newStatus,
                        updatedAt = now,
                        syncStatus = "PENDING"
                    )
                    debtDao.updatePurchase(updatedPo)
                    enqueueSync(businessId, "purchases", updatedPo.id, "UPSERT", purchaseJson(updatedPo))
                }
            }
            enqueueSync(businessId, "supplier_payments", payId, "UPSERT", buildJsonObject {
                put("businessId", businessId)
                put("supplierId", supplierId)
                if (!purchaseId.isNullOrBlank()) put("purchaseId", purchaseId)
                put("amountMinor", amountMinor)
                put("paymentMethod", paymentMethod)
                put("reference", ref)
                put("notes", payment.notes)
                put("recordedBy", recordedBy)
            }.toString())
            val cashTx = CashTransactionEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                branchId = branchId,
                direction = "OUTFLOW",
                sourceType = "SUPPLIER_PAYMENT",
                referenceId = supplierId,
                paymentMethod = paymentMethod,
                amountMinor = amountMinor,
                description = "Supplier payment $ref",
                createdAt = now
            )
            debtDao.insertCashTransaction(cashTx)
            enqueueSync(businessId, "cash_transactions", cashTx.id, "UPSERT", cashTxJson(cashTx))
        }
        onScheduleSync()
        return Result.success(Unit)
    }

    // --- CUSTOMERS & DEBTS ---

    suspend fun createCustomer(
        businessId: String,
        fullName: String,
        phone: String,
        address: String,
        email: String,
        notes: String
    ): Result<CustomerEntity> {
        if (fullName.isBlank()) return Result.failure(IllegalArgumentException("Customer name is required"))
        val customer = CustomerEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            fullName = fullName.trim(),
            phone = phone.trim(),
            address = address.trim(),
            email = email.trim(),
            notes = notes.trim()
        )
        db.withTransaction {
            debtDao.insertCustomer(customer)
            enqueueSync(businessId, "customers", customer.id, "UPSERT", buildJsonObject {
                put("businessId", businessId)
                put("fullName", customer.fullName)
                put("phone", customer.phone)
                put("address", customer.address)
                put("email", customer.email)
                put("notes", customer.notes)
                put("registeredAt", customer.registeredAt)
            }.toString())
        }
        onScheduleSync()
        return Result.success(customer)
    }

    suspend fun recordDebtPayment(
        businessId: String,
        branchId: String,
        debtId: String,
        amountMinor: Long,
        paymentMethod: String,
        notes: String,
        recordedBy: String
    ): Result<DebtPaymentEntity> {
        if (amountMinor <= 0L) return Result.failure(IllegalArgumentException("Payment amount must be positive"))
        val debt = debtDao.getCustomerDebtById(debtId, businessId)
            ?: return Result.failure(IllegalStateException("Debt record not found"))
        val alreadyPaid = debtDao.getTotalPaidForDebt(debtId, businessId)
        val remaining = (debt.originalAmountMinor - alreadyPaid - debt.adjustmentsMinor).coerceAtLeast(0L)
        if (remaining <= 0L) {
            return Result.failure(IllegalStateException("This debt is already settled"))
        }
        if (amountMinor > remaining) {
            return Result.failure(
                IllegalArgumentException(
                    "Payment exceeds remaining balance (${FinanceEngine.formatMoney(remaining)})"
                )
            )
        }
        val now = System.currentTimeMillis()
        val receiptNo = SecurityUtils.generateInvoiceNumber("DPR")
        val payment = DebtPaymentEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            debtId = debtId,
            customerId = debt.customerId,
            amountMinor = amountMinor,
            paymentMethod = paymentMethod,
            receiptNumber = receiptNo,
            notes = notes.trim(),
            recordedBy = recordedBy,
            createdAt = now
        )
        db.withTransaction {
            debtDao.insertDebtPayment(payment)
            enqueueSync(businessId, "debt_payments", payment.id, "UPSERT", buildJsonObject {
                put("businessId", businessId)
                put("debtId", debtId)
                put("customerId", debt.customerId)
                put("amountMinor", amountMinor)
                put("paymentMethod", paymentMethod)
                put("receiptNumber", receiptNo)
                put("notes", payment.notes)
                put("recordedBy", recordedBy)
            }.toString())
            val cashTx = CashTransactionEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                branchId = branchId,
                direction = "INFLOW",
                sourceType = "DEBT_PAYMENT",
                referenceId = payment.id,
                paymentMethod = paymentMethod,
                amountMinor = amountMinor,
                description = "Debt repayment $receiptNo (${debt.customerName})",
                createdAt = now
            )
            debtDao.insertCashTransaction(cashTx)
            enqueueSync(businessId, "cash_transactions", cashTx.id, "UPSERT", cashTxJson(cashTx))
            val audit = AuditLogEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                actorName = recordedBy,
                actorRole = "STAFF",
                action = "DEBT_PAYMENT_RECORDED",
                entityType = "debt_payments",
                entityId = payment.id,
                details = "Received $amountMinor minor from ${debt.customerName} ($receiptNo)",
                createdAt = now
            )
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))

            val currency = authDao.getBusiness(businessId)?.currencyCode ?: "NGN"
            emitTransactionNotification(
                businessId = businessId,
                type = "TRANSACTION_DEBT_PAYMENT",
                title = "Debt Payment Received: $receiptNo",
                message = "${debt.customerName} paid ${FinanceEngine.formatMoney(amountMinor, currency)} ($paymentMethod)",
                referenceId = payment.id
            )
        }
        val currency = authDao.getBusiness(businessId)?.currencyCode ?: "NGN"
        onTransactionNotification(
            "Debt Payment Received: $receiptNo",
            "${debt.customerName} paid ${FinanceEngine.formatMoney(amountMinor, currency)} ($paymentMethod)",
            payment.id
        )
        onScheduleSync()
        return Result.success(payment)
    }

    // --- EXPENSES ---

    suspend fun recordExpense(
        businessId: String,
        branchId: String,
        title: String,
        categoryName: String,
        amountMinor: Long,
        description: String,
        paymentMethod: String,
        transactionDate: Long,
        receiptImageUri: String?,
        recordedBy: String
    ): Result<ExpenseEntity> {
        if (title.isBlank()) return Result.failure(IllegalArgumentException("Expense title is required"))
        if (amountMinor <= 0L) return Result.failure(IllegalArgumentException("Expense amount must be positive"))
        val now = System.currentTimeMillis()
        val expense = ExpenseEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            branchId = branchId,
            title = title.trim(),
            categoryName = categoryName.ifBlank { "Other" },
            amountMinor = amountMinor,
            description = description.trim(),
            paymentMethod = paymentMethod,
            transactionDate = transactionDate,
            receiptImageUri = receiptImageUri,
            recordedBy = recordedBy,
            createdAt = now,
            updatedAt = now
        )
        db.withTransaction {
            debtDao.insertExpense(expense)
            enqueueSync(businessId, "expenses", expense.id, "UPSERT", buildJsonObject {
                put("businessId", businessId)
                put("branchId", branchId)
                put("title", expense.title)
                put("categoryName", expense.categoryName)
                put("amountMinor", amountMinor)
                put("description", expense.description)
                put("paymentMethod", paymentMethod)
                put("transactionDate", transactionDate)
                if (!receiptImageUri.isNullOrBlank()) put("receiptImageUri", receiptImageUri)
                put("recordedBy", recordedBy)
                put("editHistoryJson", expense.editHistoryJson)
            }.toString())
            val cashTx = CashTransactionEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                branchId = branchId,
                direction = "OUTFLOW",
                sourceType = "EXPENSE",
                referenceId = expense.id,
                paymentMethod = paymentMethod,
                amountMinor = amountMinor,
                description = "${expense.title} (${expense.categoryName})",
                createdAt = transactionDate
            )
            debtDao.insertCashTransaction(cashTx)
            enqueueSync(businessId, "cash_transactions", cashTx.id, "UPSERT", cashTxJson(cashTx))
            val audit = AuditLogEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                actorName = recordedBy,
                actorRole = "STAFF",
                action = "EXPENSE_RECORDED",
                entityType = "expenses",
                entityId = expense.id,
                details = "${expense.title} • ${expense.amountMinor} minor",
                createdAt = now
            )
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))

            val currency = authDao.getBusiness(businessId)?.currencyCode ?: "NGN"
            emitTransactionNotification(
                businessId = businessId,
                type = "TRANSACTION_EXPENSE",
                title = "Expense Recorded: ${expense.title}",
                message = "${expense.categoryName} • ${FinanceEngine.formatMoney(amountMinor, currency)} ($paymentMethod)",
                referenceId = expense.id
            )
        }
        val currency = authDao.getBusiness(businessId)?.currencyCode ?: "NGN"
        onTransactionNotification(
            "Expense Recorded: ${expense.title}",
            "${expense.categoryName} • ${FinanceEngine.formatMoney(amountMinor, currency)} ($paymentMethod)",
            expense.id
        )
        onScheduleSync()
        return Result.success(expense)
    }

    private suspend fun emitTransactionNotification(
        businessId: String,
        type: String,
        title: String,
        message: String,
        referenceId: String
    ) {
        val notif = NotificationEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            type = type,
            title = title.take(160),
            message = message.take(1000),
            referenceId = referenceId
        )
        govDao.insertNotification(notif)
        enqueueSync(businessId, "notifications", notif.id, "UPSERT", buildJsonObject {
            put("businessId", businessId)
            put("type", notif.type)
            put("title", notif.title)
            put("message", notif.message)
            put("referenceId", referenceId)
            put("read", notif.isRead)
        }.toString())
    }

    private suspend fun checkAndNotifyStockLevel(product: ProductEntity) {
        val notif = when {
            product.quantity <= 0.0 -> NotificationEntity(
                id = SecurityUtils.newUuid(),
                businessId = product.businessId,
                type = "OUT_OF_STOCK",
                title = "Out of Stock: ${product.name}",
                message = "${product.name} (${product.sku}) has 0 ${product.unit} left.",
                referenceId = product.id
            )
            product.quantity <= product.minStockLevel -> NotificationEntity(
                id = SecurityUtils.newUuid(),
                businessId = product.businessId,
                type = "LOW_STOCK",
                title = "Low Stock Alert: ${product.name}",
                message = "${product.name} has ${product.quantity} ${product.unit} remaining (min ${product.minStockLevel}).",
                referenceId = product.id
            )
            else -> null
        } ?: return
        govDao.insertNotification(notif)
        enqueueSync(product.businessId, "notifications", notif.id, "UPSERT", buildJsonObject {
            put("businessId", notif.businessId)
            put("type", notif.type)
            put("title", notif.title)
            put("message", notif.message)
            if (!notif.referenceId.isNullOrBlank()) put("referenceId", notif.referenceId)
            put("read", notif.isRead)
        }.toString())
    }

    private suspend fun enqueueSync(
        businessId: String,
        tableName: String,
        recordId: String,
        operation: String,
        payloadJson: String
    ) {
        val ts = nextSyncTs()
        govDao.enqueueSync(
            SyncQueueEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                tableName = tableName,
                recordId = recordId,
                operation = operation,
                payloadJson = payloadJson,
                createdAt = ts,
                updatedAt = ts
            )
        )
    }

    private fun productJson(p: ProductEntity): String = buildJsonObject {
        put("businessId", p.businessId)
        put("branchId", p.branchId)
        if (!p.categoryId.isNullOrBlank()) put("categoryId", p.categoryId)
        put("categoryName", p.categoryName)
        put("name", p.name)
        put("sku", p.sku)
        put("barcode", p.barcode)
        put("imageUri", p.imageUri ?: "")
        put("purchasePriceMinor", p.purchasePriceMinor)
        put("sellingPriceMinor", p.sellingPriceMinor)
        put("wholesalePriceMinor", p.wholesalePriceMinor)
        put("quantity", p.quantity)
        put("minStockLevel", p.minStockLevel)
        put("unit", p.unit)
        p.expiryDate?.let { put("expiryDate", it) }
        put("archived", p.isArchived)
    }.toString()

    private fun stockMovementJson(m: StockMovementEntity): String = buildJsonObject {
        put("businessId", m.businessId)
        put("branchId", m.branchId)
        put("productId", m.productId)
        put("productName", m.productName)
        put("movementType", m.movementType)
        put("quantityDelta", m.quantityDelta)
        put("quantityAfter", m.quantityAfter)
        put("unitCostMinor", m.unitCostMinor)
        put("reason", m.reason)
        if (!m.referenceId.isNullOrBlank()) put("referenceId", m.referenceId)
        put("performedBy", m.performedBy)
    }.toString()

    private fun purchaseJson(p: PurchaseEntity): String = buildJsonObject {
        put("businessId", p.businessId)
        put("branchId", p.branchId)
        if (!p.supplierId.isNullOrBlank()) put("supplierId", p.supplierId)
        put("supplierName", p.supplierName)
        put("invoiceNumber", p.invoiceNumber)
        put("subtotalMinor", p.subtotalMinor)
        put("discountMinor", p.discountMinor)
        put("taxMinor", p.taxMinor)
        put("totalMinor", p.totalMinor)
        put("amountPaidMinor", p.amountPaidMinor)
        put("balanceDueMinor", p.balanceDueMinor)
        put("status", p.status)
        put("notes", p.notes)
        put("recordedBy", p.recordedBy)
    }.toString()

    private fun customerDebtJson(d: CustomerDebtEntity): String = buildJsonObject {
        put("businessId", d.businessId)
        put("customerId", d.customerId)
        put("customerName", d.customerName)
        if (!d.saleId.isNullOrBlank()) put("saleId", d.saleId)
        put("invoiceNumber", d.invoiceNumber)
        put("originalAmountMinor", d.originalAmountMinor)
        put("adjustmentsMinor", d.adjustmentsMinor)
        d.dueDate?.let { put("dueDate", it) }
        put("notes", d.notes)
    }.toString()

    private fun cashTxJson(c: CashTransactionEntity): String = buildJsonObject {
        put("businessId", c.businessId)
        put("branchId", c.branchId)
        put("direction", c.direction)
        put("sourceType", c.sourceType)
        put("referenceId", c.referenceId)
        put("paymentMethod", c.paymentMethod)
        put("amountMinor", c.amountMinor)
        put("description", c.description)
    }.toString()

    private fun auditJson(a: AuditLogEntity): String = buildJsonObject {
        put("businessId", a.businessId)
        put("actorName", a.actorName)
        put("actorRole", a.actorRole)
        put("action", a.action)
        put("entityType", a.entityType)
        put("entityId", a.entityId)
        put("details", a.details)
    }.toString()

    // --- WORKFLOWS: BULK CSV IMPORT, BRANCH TRANSFERS, CASH SHIFTS, PROFORMA QUOTES ---

    suspend fun bulkImportProducts(
        userId: String,
        businessId: String,
        branchId: String,
        rows: List<BulkCsvProductRow>,
        performedBy: String
    ): Result<Int> {
        val validRows = rows.filter { it.name.isNotBlank() }
        if (validRows.isEmpty()) return Result.failure(IllegalArgumentException("No valid product rows to import"))

        val ownerUserId = authDao.getBusiness(businessId)?.ownerUserId?.takeIf { it.isNotBlank() } ?: userId
        val sub = govDao.getSubscriptionForUser(ownerUserId)
        val plans = govDao.getSubscriptionPlansOnce()
        val ent = com.example.core.security.SubscriptionEntitlements.resolveEffectiveEntitlements(sub, plans)
        if (!ent.capabilities.featureBulkImport) {
            return Result.failure(IllegalStateException("Bulk CSV Import requires Starter plan or higher."))
        }
        val maxProducts = com.example.core.security.SubscriptionEntitlements.toMaxLimitOrUnlimited(ent.limits.maxProducts)
        val currentCount = invDao.countActiveProducts(businessId)
        if (currentCount + validRows.size > maxProducts) {
            val remaining = (maxProducts - currentCount).coerceAtLeast(0)
            return Result.failure(
                IllegalStateException("CSV has ${validRows.size} products but only $remaining product slot(s) remain on ${ent.effectivePlan.name} ($maxProducts max).")
            )
        }

        val existingSkus = invDao.getActiveProductsOnce(businessId).map { it.sku.uppercase() }.toMutableSet()
        val now = System.currentTimeMillis()
        var imported = 0

        db.withTransaction {
            validRows.forEach { row ->
                var candidateSku = row.sku.trim().ifBlank { SecurityUtils.generateSku() }.uppercase()
                while (candidateSku in existingSkus) {
                    candidateSku = "${candidateSku.take(12)}-${SecurityUtils.newUuid().take(4).uppercase()}"
                }
                existingSkus.add(candidateSku)

                val product = ProductEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    branchId = branchId,
                    categoryName = row.categoryName.trim().ifBlank { "General" },
                    name = row.name.trim(),
                    sku = candidateSku,
                    barcode = row.barcode.trim(),
                    purchasePriceMinor = row.purchasePriceMinor.coerceAtLeast(0L),
                    sellingPriceMinor = row.sellingPriceMinor.coerceAtLeast(0L),
                    wholesalePriceMinor = row.wholesalePriceMinor.coerceAtLeast(0L),
                    quantity = row.quantity.coerceAtLeast(0.0),
                    minStockLevel = row.minStockLevel.coerceAtLeast(0.0),
                    unit = row.unit.trim().ifBlank { "pcs" },
                    createdAt = now,
                    updatedAt = now
                )
                invDao.insertProduct(product)
                enqueueSync(businessId, "products", product.id, "UPSERT", productJson(product))
                if (product.quantity > 0.0) {
                    val openingMove = StockMovementEntity(
                        id = SecurityUtils.newUuid(),
                        businessId = businessId,
                        branchId = branchId,
                        productId = product.id,
                        productName = product.name,
                        movementType = "OPENING_STOCK",
                        quantityDelta = product.quantity,
                        quantityAfter = product.quantity,
                        unitCostMinor = product.purchasePriceMinor,
                        reason = "CSV bulk import",
                        performedBy = performedBy,
                        createdAt = now
                    )
                    invDao.insertStockMovement(openingMove)
                    enqueueSync(businessId, "stock_movements", openingMove.id, "UPSERT", stockMovementJson(openingMove))
                }
                imported++
            }
            val audit = AuditLogEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                actorName = performedBy,
                actorRole = "STAFF",
                action = "BULK_CSV_IMPORT",
                entityType = "products",
                entityId = businessId,
                details = "Imported $imported product(s) from CSV",
                createdAt = now
            )
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))
        }
        onScheduleSync()
        return Result.success(imported)
    }

    suspend fun transferStockBetweenBranches(
        userId: String,
        businessId: String,
        fromBranchId: String,
        fromBranchName: String,
        toBranchId: String,
        toBranchName: String,
        productId: String,
        quantity: Double,
        notes: String,
        performedBy: String
    ): Result<BranchTransferEntity> {
        if (fromBranchId.isBlank() || toBranchId.isBlank() || fromBranchId == toBranchId) {
            return Result.failure(IllegalArgumentException("Select two different branches for transfer"))
        }
        if (quantity <= 0.0) {
            return Result.failure(IllegalArgumentException("Transfer quantity must be greater than zero"))
        }
        val ownerUserId = authDao.getBusiness(businessId)?.ownerUserId?.takeIf { it.isNotBlank() } ?: userId
        val sub = govDao.getSubscriptionForUser(ownerUserId)
        val plans = govDao.getSubscriptionPlansOnce()
        val ent = com.example.core.security.SubscriptionEntitlements.resolveEffectiveEntitlements(sub, plans)
        if (!ent.capabilities.featureBranchTransfers) {
            return Result.failure(IllegalStateException("Inter-branch stock transfers require Business Plus plan."))
        }

        val source = invDao.getProductById(productId, businessId)
            ?: return Result.failure(IllegalStateException("Source product not found"))
        if (source.quantity < quantity) {
            return Result.failure(IllegalStateException("Insufficient stock (${source.quantity} ${source.unit} available in ${fromBranchName.ifBlank { "source branch" }})"))
        }

        val now = System.currentTimeMillis()
        val transferId = SecurityUtils.newUuid()
        val allProducts = invDao.getActiveProductsOnce(businessId)
        val sourceSkuBase = source.sku.substringBefore("-BR-")
        val existingDest = allProducts.firstOrNull { p ->
            p.id != source.id &&
                p.branchId == toBranchId &&
                (p.name.equals(source.name, ignoreCase = true) ||
                    p.sku.substringBefore("-BR-").equals(sourceSkuBase, ignoreCase = true))
        }

        val transfer = BranchTransferEntity(
            id = transferId,
            businessId = businessId,
            fromBranchId = fromBranchId,
            fromBranchName = fromBranchName.ifBlank { "Source Branch" },
            toBranchId = toBranchId,
            toBranchName = toBranchName.ifBlank { "Destination Branch" },
            productId = source.id,
            productName = source.name,
            quantity = quantity,
            notes = notes.trim(),
            performedBy = performedBy,
            createdAt = now
        )

        db.withTransaction {
            val updatedSource = source.copy(
                quantity = (source.quantity - quantity).coerceAtLeast(0.0),
                updatedAt = now,
                syncStatus = "PENDING"
            )
            invDao.updateProduct(updatedSource)
            enqueueSync(businessId, "products", updatedSource.id, "UPSERT", productJson(updatedSource))

            val outMove = StockMovementEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                branchId = fromBranchId,
                productId = source.id,
                productName = source.name,
                movementType = "TRANSFER_OUT",
                quantityDelta = -quantity,
                quantityAfter = updatedSource.quantity,
                unitCostMinor = source.purchasePriceMinor,
                reason = "Transfer to $toBranchName${if (notes.isNotBlank()) ": $notes" else ""}",
                referenceId = transferId,
                performedBy = performedBy,
                createdAt = now
            )
            invDao.insertStockMovement(outMove)
            enqueueSync(businessId, "stock_movements", outMove.id, "UPSERT", stockMovementJson(outMove))

            val destProduct = if (existingDest != null) {
                val updatedDest = existingDest.copy(
                    quantity = existingDest.quantity + quantity,
                    updatedAt = now,
                    syncStatus = "PENDING"
                )
                invDao.updateProduct(updatedDest)
                updatedDest
            } else {
                val existingSkus = allProducts.map { it.sku.uppercase() }.toSet()
                var destSku = "${sourceSkuBase.take(24)}-BR-${toBranchId.take(4).uppercase()}"
                var counter = 1
                while (destSku.uppercase() in existingSkus) {
                    destSku = "${sourceSkuBase.take(20)}-BR-${toBranchId.take(3).uppercase()}$counter"
                    counter++
                }
                val createdDest = ProductEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    branchId = toBranchId,
                    categoryId = source.categoryId,
                    categoryName = source.categoryName,
                    name = source.name,
                    sku = destSku,
                    barcode = source.barcode,
                    imageUri = source.imageUri,
                    purchasePriceMinor = source.purchasePriceMinor,
                    sellingPriceMinor = source.sellingPriceMinor,
                    wholesalePriceMinor = source.wholesalePriceMinor,
                    quantity = quantity,
                    minStockLevel = source.minStockLevel,
                    unit = source.unit,
                    expiryDate = source.expiryDate,
                    createdAt = now,
                    updatedAt = now
                )
                invDao.insertProduct(createdDest)
                createdDest
            }
            enqueueSync(businessId, "products", destProduct.id, "UPSERT", productJson(destProduct))

            val inMove = StockMovementEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                branchId = toBranchId,
                productId = destProduct.id,
                productName = destProduct.name,
                movementType = "TRANSFER_IN",
                quantityDelta = quantity,
                quantityAfter = destProduct.quantity,
                unitCostMinor = destProduct.purchasePriceMinor,
                reason = "Received from $fromBranchName${if (notes.isNotBlank()) ": $notes" else ""}",
                referenceId = transferId,
                performedBy = performedBy,
                createdAt = now
            )
            invDao.insertStockMovement(inMove)
            enqueueSync(businessId, "stock_movements", inMove.id, "UPSERT", stockMovementJson(inMove))

            govDao.insertBranchTransfer(transfer)
            enqueueSync(businessId, "branch_transfers", transfer.id, "UPSERT", buildJsonObject {
                put("businessId", transfer.businessId)
                put("fromBranchId", transfer.fromBranchId)
                put("fromBranchName", transfer.fromBranchName)
                put("toBranchId", transfer.toBranchId)
                put("toBranchName", transfer.toBranchName)
                put("productId", transfer.productId)
                put("productName", transfer.productName)
                put("quantity", transfer.quantity)
                put("notes", transfer.notes)
                put("performedBy", transfer.performedBy)
            }.toString())

            val audit = AuditLogEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                actorName = performedBy,
                actorRole = "STAFF",
                action = "BRANCH_TRANSFER",
                entityType = "branch_transfers",
                entityId = transfer.id,
                details = "${source.name} x$quantity: $fromBranchName -> $toBranchName",
                createdAt = now
            )
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))
        }
        onScheduleSync()
        return Result.success(transfer)
    }

    suspend fun openCashShift(
        userId: String,
        businessId: String,
        branchId: String,
        operatorName: String,
        openingFloatMinor: Long,
        notes: String = ""
    ): Result<CashShiftEntity> {
        val ownerUserId = authDao.getBusiness(businessId)?.ownerUserId?.takeIf { it.isNotBlank() } ?: userId
        val sub = govDao.getSubscriptionForUser(ownerUserId)
        val plans = govDao.getSubscriptionPlansOnce()
        val ent = com.example.core.security.SubscriptionEntitlements.resolveEffectiveEntitlements(sub, plans)
        if (!ent.capabilities.featureCashShifts) {
            return Result.failure(IllegalStateException("Cash Drawer Shifts & Z-Reports require Professional plan or higher."))
        }
        val now = System.currentTimeMillis()
        val shift = CashShiftEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            branchId = branchId,
            operatorName = operatorName.ifBlank { "Staff" },
            status = "OPEN",
            openingFloatMinor = openingFloatMinor.coerceAtLeast(0L),
            notes = notes.trim(),
            openedAt = now,
            createdAt = now,
            updatedAt = now
        )
        db.withTransaction {
            govDao.insertCashShift(shift)
            enqueueSync(businessId, "cash_shifts", shift.id, "UPSERT", cashShiftJson(shift))
            val audit = AuditLogEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                actorName = shift.operatorName,
                actorRole = "STAFF",
                action = "CASH_SHIFT_OPENED",
                entityType = "cash_shifts",
                entityId = shift.id,
                details = "Opening float ${shift.openingFloatMinor} minor",
                createdAt = now
            )
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))
        }
        onScheduleSync()
        return Result.success(shift)
    }

    suspend fun closeCashShift(
        businessId: String,
        shiftId: String,
        countedCashMinor: Long,
        cashSalesMinor: Long,
        cashExpensesMinor: Long,
        transferTotalMinor: Long,
        cardTotalMinor: Long,
        notes: String,
        closedBy: String
    ): Result<CashShiftEntity> {
        val existing = govDao.getCashShift(shiftId, businessId)
            ?: return Result.failure(IllegalStateException("Cash shift not found"))
        val expected = existing.openingFloatMinor + cashSalesMinor - cashExpensesMinor
        val counted = countedCashMinor.coerceAtLeast(0L)
        val variance = counted - expected
        val now = System.currentTimeMillis()
        val updated = existing.copy(
            status = "CLOSED",
            expectedCashMinor = expected,
            countedCashMinor = counted,
            varianceMinor = variance,
            transferTotalMinor = transferTotalMinor.coerceAtLeast(0L),
            cardTotalMinor = cardTotalMinor.coerceAtLeast(0L),
            cashSalesMinor = cashSalesMinor.coerceAtLeast(0L),
            cashExpensesMinor = cashExpensesMinor.coerceAtLeast(0L),
            notes = notes.trim(),
            closedAt = now,
            updatedAt = now,
            syncStatus = "PENDING"
        )
        db.withTransaction {
            govDao.updateCashShift(updated)
            enqueueSync(businessId, "cash_shifts", updated.id, "UPSERT", cashShiftJson(updated))
            val audit = AuditLogEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                actorName = closedBy,
                actorRole = "STAFF",
                action = "CASH_SHIFT_CLOSED",
                entityType = "cash_shifts",
                entityId = updated.id,
                details = "Expected $expected, Counted $counted, Variance $variance",
                createdAt = now
            )
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))
        }
        onScheduleSync()
        return Result.success(updated)
    }

    suspend fun saveQuote(
        userId: String,
        businessId: String,
        branchId: String,
        customerId: String?,
        customerName: String,
        customerPhone: String,
        itemsSummaryJson: String,
        subtotalMinor: Long,
        discountMinor: Long,
        taxMinor: Long,
        totalMinor: Long,
        validDays: Int,
        notes: String,
        createdBy: String
    ): Result<QuoteEntity> {
        val ownerUserId = authDao.getBusiness(businessId)?.ownerUserId?.takeIf { it.isNotBlank() } ?: userId
        val sub = govDao.getSubscriptionForUser(ownerUserId)
        val plans = govDao.getSubscriptionPlansOnce()
        val ent = com.example.core.security.SubscriptionEntitlements.resolveEffectiveEntitlements(sub, plans)
        if (!ent.capabilities.featureQuotes) {
            return Result.failure(IllegalStateException("Proforma Quotes require Starter plan or higher."))
        }
        val now = System.currentTimeMillis()
        val quote = QuoteEntity(
            id = SecurityUtils.newUuid(),
            businessId = businessId,
            branchId = branchId,
            quoteNumber = SecurityUtils.generateInvoiceNumber("QT"),
            customerId = customerId,
            customerName = customerName.ifBlank { "Walk-in Customer" },
            customerPhone = customerPhone.trim(),
            itemsSummaryJson = itemsSummaryJson,
            subtotalMinor = subtotalMinor.coerceAtLeast(0L),
            discountMinor = discountMinor.coerceAtLeast(0L),
            taxMinor = taxMinor.coerceAtLeast(0L),
            totalMinor = totalMinor.coerceAtLeast(0L),
            validUntil = now + validDays.coerceIn(1, 90) * 86_400_000L,
            status = "SENT",
            notes = notes.trim(),
            createdBy = createdBy.ifBlank { "Staff" },
            createdAt = now,
            updatedAt = now
        )
        db.withTransaction {
            govDao.insertQuote(quote)
            enqueueSync(businessId, "quotes", quote.id, "UPSERT", quoteJson(quote))
            val audit = AuditLogEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                actorName = quote.createdBy,
                actorRole = "STAFF",
                action = "QUOTE_CREATED",
                entityType = "quotes",
                entityId = quote.id,
                details = "${quote.quoteNumber} for ${quote.customerName} • ${quote.totalMinor} minor",
                createdAt = now
            )
            govDao.insertAuditLog(audit)
            enqueueSync(businessId, "audit_logs", audit.id, "UPSERT", auditJson(audit))
        }
        onScheduleSync()
        return Result.success(quote)
    }

    suspend fun markQuoteConverted(
        businessId: String,
        quoteId: String,
        convertedSaleId: String
    ) {
        val existing = govDao.getQuote(quoteId, businessId) ?: return
        val now = System.currentTimeMillis()
        val updated = existing.copy(
            status = "CONVERTED",
            convertedSaleId = convertedSaleId,
            updatedAt = now,
            syncStatus = "PENDING"
        )
        db.withTransaction {
            govDao.updateQuote(updated)
            enqueueSync(businessId, "quotes", updated.id, "UPSERT", quoteJson(updated))
        }
        onScheduleSync()
    }

    private fun cashShiftJson(s: CashShiftEntity): String = buildJsonObject {
        put("businessId", s.businessId)
        put("branchId", s.branchId)
        put("operatorName", s.operatorName)
        put("status", s.status)
        put("openingFloatMinor", s.openingFloatMinor)
        put("expectedCashMinor", s.expectedCashMinor)
        put("countedCashMinor", s.countedCashMinor)
        put("varianceMinor", s.varianceMinor)
        put("transferTotalMinor", s.transferTotalMinor)
        put("cardTotalMinor", s.cardTotalMinor)
        put("cashSalesMinor", s.cashSalesMinor)
        put("cashExpensesMinor", s.cashExpensesMinor)
        put("notes", s.notes)
        put("openedAt", s.openedAt)
        s.closedAt?.let { put("closedAt", it) }
    }.toString()

    private fun quoteJson(q: QuoteEntity): String = buildJsonObject {
        put("businessId", q.businessId)
        put("branchId", q.branchId)
        put("quoteNumber", q.quoteNumber)
        if (!q.customerId.isNullOrBlank()) put("customerId", q.customerId)
        put("customerName", q.customerName)
        put("customerPhone", q.customerPhone)
        put("itemsSummaryJson", q.itemsSummaryJson)
        put("subtotalMinor", q.subtotalMinor)
        put("discountMinor", q.discountMinor)
        put("taxMinor", q.taxMinor)
        put("totalMinor", q.totalMinor)
        put("validUntil", q.validUntil)
        put("status", q.status)
        if (!q.convertedSaleId.isNullOrBlank()) put("convertedSaleId", q.convertedSaleId)
        put("notes", q.notes)
        put("createdBy", q.createdBy)
    }.toString()

    // --- OBSERVATION STREAMS ---
    fun observeCategories(businessId: String): Flow<List<CategoryEntity>> = invDao.observeCategories(businessId)
    fun observeActiveProducts(businessId: String): Flow<List<ProductEntity>> = invDao.observeActiveProducts(businessId)
    fun observeAllProducts(businessId: String): Flow<List<ProductEntity>> = invDao.observeAllProducts(businessId)
    fun observeProduct(productId: String, businessId: String): Flow<ProductEntity?> = invDao.observeProductById(productId, businessId)
    fun observeStockMovements(businessId: String): Flow<List<StockMovementEntity>> = invDao.observeStockMovements(businessId)
    fun observeProductMovements(businessId: String, productId: String): Flow<List<StockMovementEntity>> = invDao.observeProductMovements(businessId, productId)
    fun observeSales(businessId: String): Flow<List<SaleEntity>> = invDao.observeSales(businessId)
    fun observeSale(saleId: String, businessId: String): Flow<SaleEntity?> = invDao.observeSaleById(saleId, businessId)
    fun observeSaleItems(saleId: String, businessId: String): Flow<List<SaleItemEntity>> = invDao.observeSaleItems(saleId, businessId)
    fun observeAllSaleItems(businessId: String): Flow<List<SaleItemEntity>> = invDao.observeAllSaleItems(businessId)
    fun observeAllSalePayments(businessId: String): Flow<List<SalePaymentEntity>> = invDao.observeAllSalePayments(businessId)
    fun observeCustomers(businessId: String): Flow<List<CustomerEntity>> = debtDao.observeCustomers(businessId)
    fun observeCustomer(customerId: String, businessId: String): Flow<CustomerEntity?> = debtDao.observeCustomerById(customerId, businessId)
    fun observeCustomerDebts(businessId: String): Flow<List<CustomerDebtEntity>> = debtDao.observeCustomerDebts(businessId)
    fun observeDebtPayments(businessId: String): Flow<List<DebtPaymentEntity>> = debtDao.observeDebtPayments(businessId)
    fun observeSuppliers(businessId: String): Flow<List<SupplierEntity>> = debtDao.observeSuppliers(businessId)
    fun observeSupplier(supplierId: String, businessId: String): Flow<SupplierEntity?> = debtDao.observeSupplierById(supplierId, businessId)
    fun observePurchases(businessId: String): Flow<List<PurchaseEntity>> = debtDao.observePurchases(businessId)
    fun observePurchase(purchaseId: String, businessId: String): Flow<PurchaseEntity?> = debtDao.observePurchaseById(purchaseId, businessId)
    fun observePurchaseItems(purchaseId: String, businessId: String): Flow<List<PurchaseItemEntity>> = debtDao.observePurchaseItems(purchaseId, businessId)
    fun observeSupplierPayments(businessId: String): Flow<List<SupplierPaymentEntity>> = debtDao.observeSupplierPayments(businessId)
    fun observeExpenses(businessId: String): Flow<List<ExpenseEntity>> = debtDao.observeExpenses(businessId)
    fun observeExpense(expenseId: String, businessId: String): Flow<ExpenseEntity?> = debtDao.observeExpenseById(expenseId, businessId)
    fun observeExpenseCategories(businessId: String): Flow<List<ExpenseCategoryEntity>> = debtDao.observeExpenseCategories(businessId)
    fun observeCashTransactions(businessId: String): Flow<List<CashTransactionEntity>> = debtDao.observeCashTransactions(businessId)
    fun observeBranchTransfers(businessId: String): Flow<List<BranchTransferEntity>> = govDao.observeBranchTransfers(businessId)
    fun observeCashShifts(businessId: String): Flow<List<CashShiftEntity>> = govDao.observeCashShifts(businessId)
    fun observeQuotes(businessId: String): Flow<List<QuoteEntity>> = govDao.observeQuotes(businessId)
}
