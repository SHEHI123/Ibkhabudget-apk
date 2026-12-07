package com.example.data.local.entity

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "categories",
    indices = [Index(value = ["businessId"])]
)
data class CategoryEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val name: String,
    val description: String = "",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "products",
    indices = [
        Index(value = ["businessId"]),
        Index(value = ["businessId", "sku"], unique = true),
        Index(value = ["barcode"])
    ]
)
data class ProductEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val branchId: String,
    val categoryId: String? = null,
    val categoryName: String = "General",
    val name: String,
    val sku: String,
    val barcode: String = "",
    val imageUri: String? = null,
    val purchasePriceMinor: Long,
    val sellingPriceMinor: Long,
    val wholesalePriceMinor: Long = 0L,
    val quantity: Double,
    val minStockLevel: Double = 5.0,
    val unit: String = "pcs",
    val expiryDate: Long? = null,
    val isArchived: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "stock_movements",
    indices = [Index(value = ["businessId"]), Index(value = ["productId"])]
)
data class StockMovementEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val branchId: String,
    val productId: String,
    val productName: String,
    val movementType: String, // OPENING_STOCK, SALE, PURCHASE, ADJUSTMENT, DAMAGE, RETURN_IN, RETURN_OUT, TRANSFER_OUT, TRANSFER_IN, REVERSAL
    val quantityDelta: Double,
    val quantityAfter: Double,
    val unitCostMinor: Long,
    val reason: String,
    val referenceId: String? = null,
    val performedBy: String,
    val createdAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "sales",
    indices = [
        Index(value = ["businessId"]),
        Index(value = ["businessId", "invoiceNumber"], unique = true),
        Index(value = ["customerId"])
    ]
)
data class SaleEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val branchId: String,
    val invoiceNumber: String,
    val customerId: String? = null,
    val customerName: String = "Walk-in Customer",
    val subtotalMinor: Long,
    val discountMinor: Long = 0L,
    val taxMinor: Long = 0L,
    val totalMinor: Long,
    val totalCostMinor: Long,
    val amountPaidMinor: Long,
    val balanceDueMinor: Long,
    val paymentMethod: String, // CASH, TRANSFER, CARD, CREDIT, SPLIT
    val status: String = "COMPLETED", // COMPLETED, PARTIAL, CREDIT, REVERSED
    val notes: String = "",
    val cashierName: String,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "sale_items",
    indices = [Index(value = ["saleId"]), Index(value = ["productId"])]
)
data class SaleItemEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val saleId: String,
    val productId: String,
    val productName: String,
    val quantity: Double,
    val unitSellingPriceMinor: Long,
    val unitPurchaseCostMinor: Long,
    val lineTotalMinor: Long,
    val lineCostMinor: Long,
    val createdAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "sale_payments",
    indices = [Index(value = ["businessId"]), Index(value = ["saleId"])]
)
data class SalePaymentEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val saleId: String,
    val paymentMethod: String,
    val amountMinor: Long,
    val reference: String = "",
    val receivedBy: String,
    val createdAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "returns",
    indices = [Index(value = ["businessId"]), Index(value = ["saleId"])]
)
data class ReturnEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val saleId: String? = null,
    val purchaseId: String? = null,
    val returnType: String, // SALE_REVERSAL, CUSTOMER_RETURN, PURCHASE_RETURN
    val totalAmountMinor: Long,
    val reason: String,
    val authorizedBy: String,
    val createdAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)
