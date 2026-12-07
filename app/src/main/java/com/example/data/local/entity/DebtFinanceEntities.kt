package com.example.data.local.entity

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "customers",
    indices = [Index(value = ["businessId"])]
)
data class CustomerEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val fullName: String,
    val phone: String = "",
    val address: String = "",
    val email: String = "",
    val notes: String = "",
    val registeredAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "customer_debts",
    indices = [Index(value = ["businessId"]), Index(value = ["customerId"])]
)
data class CustomerDebtEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val customerId: String,
    val customerName: String,
    val saleId: String? = null,
    val invoiceNumber: String = "",
    val originalAmountMinor: Long,
    val adjustmentsMinor: Long = 0L,
    val dueDate: Long? = null,
    val notes: String = "",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "debt_payments",
    indices = [Index(value = ["businessId"]), Index(value = ["debtId"]), Index(value = ["customerId"])]
)
data class DebtPaymentEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val debtId: String,
    val customerId: String,
    val amountMinor: Long,
    val paymentMethod: String,
    val receiptNumber: String,
    val notes: String = "",
    val recordedBy: String,
    val createdAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "suppliers",
    indices = [Index(value = ["businessId"])]
)
data class SupplierEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val name: String,
    val contactPerson: String = "",
    val phone: String = "",
    val email: String = "",
    val address: String = "",
    val notes: String = "",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "purchases",
    indices = [Index(value = ["businessId"]), Index(value = ["supplierId"])]
)
data class PurchaseEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val branchId: String,
    val supplierId: String? = null,
    val supplierName: String,
    val invoiceNumber: String,
    val subtotalMinor: Long,
    val discountMinor: Long = 0L,
    val taxMinor: Long = 0L,
    val totalMinor: Long,
    val amountPaidMinor: Long,
    val balanceDueMinor: Long,
    val status: String = "CONFIRMED", // CONFIRMED, PARTIAL, CREDIT, RETURNED
    val notes: String = "",
    val recordedBy: String,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "purchase_items",
    indices = [Index(value = ["purchaseId"]), Index(value = ["productId"])]
)
data class PurchaseItemEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val purchaseId: String,
    val productId: String,
    val productName: String,
    val quantity: Double,
    val unitPurchasePriceMinor: Long,
    val lineTotalMinor: Long,
    val createdAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "supplier_payments",
    indices = [Index(value = ["businessId"]), Index(value = ["supplierId"])]
)
data class SupplierPaymentEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val supplierId: String,
    val purchaseId: String? = null,
    val amountMinor: Long,
    val paymentMethod: String,
    val reference: String = "",
    val notes: String = "",
    val recordedBy: String,
    val createdAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "expense_categories",
    indices = [Index(value = ["businessId"])]
)
data class ExpenseCategoryEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val name: String,
    val iconKey: String = "receipt"
)

@Entity(
    tableName = "expenses",
    indices = [Index(value = ["businessId"]), Index(value = ["transactionDate"])]
)
data class ExpenseEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val branchId: String,
    val title: String,
    val categoryName: String,
    val amountMinor: Long,
    val description: String = "",
    val paymentMethod: String, // CASH, TRANSFER, CARD
    val transactionDate: Long = System.currentTimeMillis(),
    val receiptImageUri: String? = null,
    val recordedBy: String,
    val editHistoryJson: String = "[]",
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "cash_transactions",
    indices = [Index(value = ["businessId"]), Index(value = ["createdAt"])]
)
data class CashTransactionEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val branchId: String,
    val direction: String, // INFLOW, OUTFLOW
    val sourceType: String, // SALE_PAYMENT, DEBT_PAYMENT, EXPENSE, SUPPLIER_PAYMENT, REFUND
    val referenceId: String,
    val paymentMethod: String,
    val amountMinor: Long,
    val description: String,
    val createdAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)
