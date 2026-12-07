package com.example.data.repository

import androidx.room.withTransaction
import com.example.core.finance.FinanceEngine
import com.example.core.security.SecurityUtils
import com.example.data.local.IbKhaDatabase
import com.example.data.local.entity.AuditLogEntity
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
import com.example.data.local.entity.SupplierEntity
import com.example.data.local.entity.SupplierPaymentEntity
import com.example.data.local.entity.SyncQueueEntity
import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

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

class OperationsRepository(private val db: IbKhaDatabase) {
    private val authDao = db.authBusinessDao()
    private val invDao = db.inventorySalesDao()
    private val debtDao = db.debtFinanceDao()
    private val govDao = db.governanceSyncDao()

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
                put("id", cat.id)
                put("business_id", businessId)
                put("name", cat.name)
                put("description", cat.description)
            }.toString())
        }
        return Result.success(cat)
    }

    suspend fun deleteCategory(businessId: String, categoryId: String) {
        db.withTransaction {
            invDao.deleteCategory(categoryId, businessId)
            enqueueSync(businessId, "categories", categoryId, "DELETE", buildJsonObject {
                put("id", categoryId)
                put("business_id", businessId)
            }.toString())
        }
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

        val sub = govDao.getSubscriptionForUser(userId)
        val maxProducts = when (sub?.planCode) {
            "STARTER" -> 500
            "PROFESSIONAL", "BUSINESS_PLUS" -> Int.MAX_VALUE
            else -> 30
        }
        val currentCount = invDao.countActiveProducts(businessId)
        if (currentCount >= maxProducts) {
            return Result.failure(IllegalStateException("Product limit ($maxProducts) reached for your ${sub?.planCode ?: "FREE"} plan. Upgrade to add more products."))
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
            if (product.quantity > 0.0) {
                invDao.insertStockMovement(
                    StockMovementEntity(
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
                )
            }
            checkAndNotifyStockLevel(product)
            enqueueSync(businessId, "products", product.id, "UPSERT", buildJsonObject {
                put("id", product.id)
                put("business_id", businessId)
                put("branch_id", branchId)
                put("category_name", product.categoryName)
                put("name", product.name)
                put("sku", product.sku)
                put("barcode", product.barcode)
                put("purchase_price_minor", product.purchasePriceMinor)
                put("selling_price_minor", product.sellingPriceMinor)
                put("wholesale_price_minor", product.wholesalePriceMinor)
                put("quantity", product.quantity)
                put("min_stock_level", product.minStockLevel)
                put("unit", product.unit)
                put("is_archived", product.isArchived)
            }.toString())
        }
        return Result.success(product)
    }

    /**
     * Edits product metadata and pricing without silently mutating stock quantity.
     * All stock changes must go through adjustStock / sale / purchase / transfer.
     */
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
        performedBy: String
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
            imageUri = imageUri ?: existing.imageUri,
            updatedAt = now,
            syncStatus = "PENDING"
        )
        db.withTransaction {
            invDao.updateProduct(updated)
            govDao.insertAuditLog(
                AuditLogEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    actorName = performedBy,
                    actorRole = "STAFF",
                    action = "PRODUCT_UPDATED",
                    entityType = "products",
                    entityId = productId,
                    details = "Updated metadata/pricing for ${updated.name}"
                )
            )
            enqueueSync(businessId, "products", productId, "UPSERT", buildJsonObject {
                put("id", productId)
                put("business_id", businessId)
                put("branch_id", updated.branchId)
                put("category_name", updated.categoryName)
                put("name", updated.name)
                put("sku", updated.sku)
                put("barcode", updated.barcode)
                put("purchase_price_minor", updated.purchasePriceMinor)
                put("selling_price_minor", updated.sellingPriceMinor)
                put("wholesale_price_minor", updated.wholesalePriceMinor)
                put("quantity", updated.quantity)
                put("min_stock_level", updated.minStockLevel)
                put("unit", updated.unit)
                put("is_archived", updated.isArchived)
            }.toString())
        }
        return Result.success(Unit)
    }

    suspend fun archiveProduct(businessId: String, productId: String, archive: Boolean, actorName: String) {
        val existing = invDao.getProductById(productId, businessId) ?: return
        val updated = existing.copy(isArchived = archive, updatedAt = System.currentTimeMillis(), syncStatus = "PENDING")
        db.withTransaction {
            invDao.updateProduct(updated)
            govDao.insertAuditLog(
                AuditLogEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    actorName = actorName,
                    actorRole = "STAFF",
                    action = if (archive) "PRODUCT_ARCHIVED" else "PRODUCT_RESTORED",
                    entityType = "products",
                    entityId = productId,
                    details = "${if (archive) "Archived" else "Restored"} ${existing.name}"
                )
            )
            enqueueSync(businessId, "products", productId, "UPSERT", buildJsonObject {
                put("id", updated.id)
                put("business_id", businessId)
                put("branch_id", updated.branchId)
                put("name", updated.name)
                put("sku", updated.sku)
                put("purchase_price_minor", updated.purchasePriceMinor)
                put("selling_price_minor", updated.sellingPriceMinor)
                put("quantity", updated.quantity)
                put("is_archived", updated.isArchived)
            }.toString())
        }
    }

    suspend fun adjustStock(
        businessId: String,
        branchId: String,
        productId: String,
        movementType: String, // ADJUSTMENT, DAMAGE, RETURN_IN, RETURN_OUT, TRANSFER_OUT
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
            govDao.insertAuditLog(
                AuditLogEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    actorName = performedBy,
                    actorRole = "STAFF",
                    action = "STOCK_$movementType",
                    entityType = "stock_movements",
                    entityId = mov.id,
                    details = "${product.name}: ${if (quantityDelta >= 0) "+" else ""}$quantityDelta ($fullReason)"
                )
            )
            enqueueSync(businessId, "stock_movements", mov.id, "UPSERT", buildJsonObject {
                put("id", mov.id)
                put("business_id", businessId)
                put("branch_id", branchId)
                put("product_id", productId)
                put("product_name", product.name)
                put("movement_type", movementType)
                put("quantity_delta", quantityDelta)
                put("quantity_after", newQty)
                put("unit_cost_minor", product.purchasePriceMinor)
                put("reason", fullReason.trim())
                put("performed_by", performedBy)
            }.toString())
        }
        return Result.success(Unit)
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
        paymentMethod: String, // CASH, TRANSFER, CARD, CREDIT, SPLIT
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

            for ((product, qtySold) in productsToUpdate) {
                val newQty = product.quantity - qtySold
                val updatedProduct = product.copy(quantity = newQty, updatedAt = now, syncStatus = "PENDING")
                invDao.updateProduct(updatedProduct)
                invDao.insertStockMovement(
                    StockMovementEntity(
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
                )
                checkAndNotifyStockLevel(updatedProduct)
            }

            if (effectivePaid > 0L) {
                val payMethod = if (paymentMethod == "CREDIT") "CASH" else paymentMethod
                invDao.insertSalePayment(
                    SalePaymentEntity(
                        id = SecurityUtils.newUuid(),
                        businessId = businessId,
                        saleId = saleId,
                        paymentMethod = payMethod,
                        amountMinor = effectivePaid,
                        reference = invoiceNo,
                        receivedBy = cashierName,
                        createdAt = now
                    )
                )
                debtDao.insertCashTransaction(
                    CashTransactionEntity(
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
                )
            }

            if (balanceDue > 0L && !customerId.isNullOrBlank()) {
                debtDao.insertCustomerDebt(
                    CustomerDebtEntity(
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
                )
            }

            govDao.insertAuditLog(
                AuditLogEntity(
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
            )
            enqueueSync(businessId, "sales", saleId, "UPSERT", buildJsonObject {
                put("id", saleId)
                put("business_id", businessId)
                put("branch_id", branchId)
                put("invoice_number", invoiceNo)
                if (!customerId.isNullOrBlank()) put("customer_id", customerId)
                put("customer_name", sale.customerName)
                put("subtotal_minor", subtotal)
                put("discount_minor", safeDiscount)
                put("tax_minor", taxMinor)
                put("total_minor", totalMinor)
                put("total_cost_minor", totalCost)
                put("amount_paid_minor", effectivePaid)
                put("balance_due_minor", balanceDue)
                put("payment_method", paymentMethod)
                put("status", status)
                put("notes", sale.notes)
                put("cashier_name", cashierName)
                put("created_at", com.example.data.remote.SupabaseSyncClient.isoTimestamp(now))
            }.toString())
        }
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
            invDao.updateSale(sale.copy(status = "REVERSED", updatedAt = now, syncStatus = "PENDING"))
            invDao.insertReturn(
                ReturnEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = businessId,
                    saleId = saleId,
                    returnType = "SALE_REVERSAL",
                    totalAmountMinor = sale.totalMinor,
                    reason = reason.ifBlank { "Authorized sale reversal" },
                    authorizedBy = authorizedBy,
                    createdAt = now
                )
            )
            for (item in items) {
                val product = invDao.getProductById(item.productId, businessId)
                if (product != null) {
                    val restoredQty = product.quantity + item.quantity
                    invDao.updateProduct(product.copy(quantity = restoredQty, updatedAt = now, syncStatus = "PENDING"))
                    invDao.insertStockMovement(
                        StockMovementEntity(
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
                    )
                }
            }
            if (sale.amountPaidMinor > 0L) {
                debtDao.insertCashTransaction(
                    CashTransactionEntity(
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
                )
            }
            val linkedDebt = debtDao.getCustomerDebtBySaleId(saleId, businessId)
            if (linkedDebt != null) {
                val paidOnDebt = debtDao.getTotalPaidForDebt(linkedDebt.id, businessId)
                val exactAdjustment = (linkedDebt.originalAmountMinor - paidOnDebt).coerceAtLeast(0L)
                debtDao.updateCustomerDebt(
                    linkedDebt.copy(
                        adjustmentsMinor = exactAdjustment,
                        notes = "${linkedDebt.notes} [Reversed]",
                        updatedAt = now
                    )
                )
            }
            govDao.insertAuditLog(
                AuditLogEntity(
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
            )
            enqueueSync(businessId, "sales", saleId, "UPSERT", buildJsonObject {
                put("id", saleId)
                put("business_id", businessId)
                put("branch_id", sale.branchId)
                put("invoice_number", sale.invoiceNumber)
                put("subtotal_minor", sale.subtotalMinor)
                put("total_minor", sale.totalMinor)
                put("total_cost_minor", sale.totalCostMinor)
                put("amount_paid_minor", sale.amountPaidMinor)
                put("balance_due_minor", sale.balanceDueMinor)
                put("payment_method", sale.paymentMethod)
                put("status", "REVERSED")
                put("cashier_name", sale.cashierName)
            }.toString())
        }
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
                put("id", supplier.id)
                put("business_id", businessId)
                put("name", supplier.name)
                put("contact_person", supplier.contactPerson)
                put("phone", supplier.phone)
                put("email", supplier.email)
                put("address", supplier.address)
            }.toString())
        }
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
            for ((product, line) in updates) {
                val newQty = product.quantity + line.quantity
                invDao.updateProduct(
                    product.copy(
                        quantity = newQty,
                        purchasePriceMinor = if (line.unitPurchasePriceMinor > 0L) line.unitPurchasePriceMinor else product.purchasePriceMinor,
                        updatedAt = now,
                        syncStatus = "PENDING"
                    )
                )
                invDao.insertStockMovement(
                    StockMovementEntity(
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
                )
            }
            if (paid > 0L) {
                if (!supplierId.isNullOrBlank()) {
                    debtDao.insertSupplierPayment(
                        SupplierPaymentEntity(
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
                    )
                }
                debtDao.insertCashTransaction(
                    CashTransactionEntity(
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
                )
            }
            govDao.insertAuditLog(
                AuditLogEntity(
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
            )
            enqueueSync(businessId, "purchases", purchaseId, "UPSERT", buildJsonObject {
                put("id", purchaseId)
                put("business_id", businessId)
                put("branch_id", branchId)
                if (!supplierId.isNullOrBlank()) put("supplier_id", supplierId)
                put("supplier_name", purchase.supplierName)
                put("invoice_number", invoiceNo)
                put("subtotal_minor", subtotal)
                put("discount_minor", discountMinor)
                put("tax_minor", taxMinor)
                put("total_minor", totalMinor)
                put("amount_paid_minor", paid)
                put("balance_due_minor", balanceDue)
                put("status", status)
                put("recorded_by", recordedBy)
            }.toString())
        }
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
            debtDao.insertSupplierPayment(
                SupplierPaymentEntity(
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
            )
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
                    debtDao.updatePurchase(
                        po.copy(
                            amountPaidMinor = newPaid,
                            balanceDueMinor = newBalance,
                            status = newStatus,
                            updatedAt = now,
                            syncStatus = "PENDING"
                        )
                    )
                }
            }
            debtDao.insertCashTransaction(
                CashTransactionEntity(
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
            )
            enqueueSync(businessId, "supplier_payments", payId, "UPSERT", buildJsonObject {
                put("id", payId)
                put("business_id", businessId)
                put("supplier_id", supplierId)
                if (!purchaseId.isNullOrBlank()) put("purchase_id", purchaseId)
                put("amount_minor", amountMinor)
                put("payment_method", paymentMethod)
                put("reference", ref)
                put("recorded_by", recordedBy)
            }.toString())
        }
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
                put("id", customer.id)
                put("business_id", businessId)
                put("full_name", customer.fullName)
                put("phone", customer.phone)
                put("address", customer.address)
                put("email", customer.email)
            }.toString())
        }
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
            // Never overwrite debt.originalAmountMinor
            debtDao.insertDebtPayment(payment)
            debtDao.insertCashTransaction(
                CashTransactionEntity(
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
            )
            govDao.insertAuditLog(
                AuditLogEntity(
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
            )
            enqueueSync(businessId, "debt_payments", payment.id, "UPSERT", buildJsonObject {
                put("id", payment.id)
                put("business_id", businessId)
                put("debt_id", debtId)
                put("customer_id", debt.customerId)
                put("amount_minor", amountMinor)
                put("payment_method", paymentMethod)
                put("receipt_number", receiptNo)
                put("recorded_by", recordedBy)
            }.toString())
        }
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
            debtDao.insertCashTransaction(
                CashTransactionEntity(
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
            )
            govDao.insertAuditLog(
                AuditLogEntity(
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
            )
            enqueueSync(businessId, "expenses", expense.id, "UPSERT", buildJsonObject {
                put("id", expense.id)
                put("business_id", businessId)
                put("branch_id", branchId)
                put("title", expense.title)
                put("category_name", expense.categoryName)
                put("amount_minor", amountMinor)
                put("payment_method", paymentMethod)
                put("transaction_date", com.example.data.remote.SupabaseSyncClient.isoTimestamp(transactionDate))
                put("recorded_by", recordedBy)
            }.toString())
        }
        return Result.success(expense)
    }

    private suspend fun checkAndNotifyStockLevel(product: ProductEntity) {
        if (product.quantity <= 0.0) {
            govDao.insertNotification(
                NotificationEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = product.businessId,
                    type = "OUT_OF_STOCK",
                    title = "Out of Stock: ${product.name}",
                    message = "${product.name} (${product.sku}) has 0 ${product.unit} left.",
                    referenceId = product.id
                )
            )
        } else if (product.quantity <= product.minStockLevel) {
            govDao.insertNotification(
                NotificationEntity(
                    id = SecurityUtils.newUuid(),
                    businessId = product.businessId,
                    type = "LOW_STOCK",
                    title = "Low Stock Alert: ${product.name}",
                    message = "${product.name} has ${product.quantity} ${product.unit} remaining (min ${product.minStockLevel}).",
                    referenceId = product.id
                )
            )
        }
    }

    private suspend fun enqueueSync(
        businessId: String,
        tableName: String,
        recordId: String,
        operation: String,
        payloadJson: String
    ) {
        govDao.enqueueSync(
            SyncQueueEntity(
                id = SecurityUtils.newUuid(),
                businessId = businessId,
                tableName = tableName,
                recordId = recordId,
                operation = operation,
                payloadJson = payloadJson
            )
        )
    }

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
}
