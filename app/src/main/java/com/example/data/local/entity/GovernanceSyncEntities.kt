package com.example.data.local.entity

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(tableName = "subscription_plans")
data class SubscriptionPlanEntity(
    @PrimaryKey val id: String,
    val code: String, // FREE, STARTER, PROFESSIONAL, BUSINESS_PLUS
    val name: String,
    val monthlyPriceMinor: Long,
    val annualPriceMinor: Long,
    val maxProducts: Int, // -1 for unlimited
    val maxBusinesses: Int,
    val maxBranches: Int = 1, // -1 for unlimited
    val maxStaff: Int = 2, // -1 for unlimited
    val monthlyExportLimit: Int = 5, // -1 for unlimited
    val featureBulkImport: Boolean = false,
    val featureQuotes: Boolean = false,
    val featureWholesale: Boolean = false,
    val featureStarterReports: Boolean = false,
    val featureCashShifts: Boolean = false,
    val featureAutoReorder: Boolean = false,
    val featureDeepAnalytics: Boolean = false,
    val featureBranchTransfers: Boolean = false,
    val featureAuditExport: Boolean = false,
    val featuresSummary: String
)

@Entity(
    tableName = "subscriptions",
    indices = [Index(value = ["userId"])]
)
data class SubscriptionEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val planCode: String,
    val billingCycle: String, // MONTHLY, ANNUAL
    val status: String, // ACTIVE, GRACE_PERIOD, EXPIRED, PENDING_VERIFICATION
    val startedAt: Long,
    val renewsAt: Long,
    val graceEndsAt: Long? = null,
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "subscription_payments",
    indices = [Index(value = ["userId"]), Index(value = ["reference"], unique = true)]
)
data class SubscriptionPaymentEntity(
    @PrimaryKey val id: String,
    val userId: String,
    val subscriptionId: String,
    val planCode: String,
    val billingCycle: String,
    val amountMinor: Long,
    val provider: String, // PAYSTACK, FLUTTERWAVE, PAYVESSEL, MANUAL
    val reference: String,
    val verificationStatus: String, // PENDING_WEBHOOK, VERIFIED, FAILED
    val createdAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "notifications",
    indices = [Index(value = ["businessId"]), Index(value = ["isRead"])]
)
data class NotificationEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val type: String, // LOW_STOCK, OUT_OF_STOCK, EXPIRING, OVERDUE_DEBT, SUBSCRIPTION, SYNC_OK, SYNC_FAIL, SUMMARY
    val title: String,
    val message: String,
    val referenceId: String? = null,
    val isRead: Boolean = false,
    val createdAt: Long = System.currentTimeMillis()
)

@Entity(
    tableName = "audit_logs",
    indices = [Index(value = ["businessId"]), Index(value = ["createdAt"])]
)
data class AuditLogEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val actorName: String,
    val actorRole: String,
    val action: String,
    val entityType: String,
    val entityId: String,
    val details: String,
    val createdAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "branch_transfers",
    indices = [Index(value = ["businessId"]), Index(value = ["createdAt"])]
)
data class BranchTransferEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val fromBranchId: String,
    val fromBranchName: String,
    val toBranchId: String,
    val toBranchName: String,
    val productId: String,
    val productName: String,
    val quantity: Double,
    val notes: String = "",
    val performedBy: String,
    val createdAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "cash_shifts",
    indices = [Index(value = ["businessId"]), Index(value = ["openedAt"])]
)
data class CashShiftEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val branchId: String,
    val operatorName: String,
    val status: String = "OPEN", // OPEN, CLOSED
    val openingFloatMinor: Long,
    val expectedCashMinor: Long = 0L,
    val countedCashMinor: Long = 0L,
    val varianceMinor: Long = 0L,
    val transferTotalMinor: Long = 0L,
    val cardTotalMinor: Long = 0L,
    val cashSalesMinor: Long = 0L,
    val cashExpensesMinor: Long = 0L,
    val notes: String = "",
    val openedAt: Long = System.currentTimeMillis(),
    val closedAt: Long? = null,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "quotes",
    indices = [Index(value = ["businessId"]), Index(value = ["createdAt"])]
)
data class QuoteEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val branchId: String,
    val quoteNumber: String,
    val customerId: String? = null,
    val customerName: String = "Walk-in Customer",
    val customerPhone: String = "",
    val itemsSummaryJson: String = "[]",
    val subtotalMinor: Long,
    val discountMinor: Long = 0L,
    val taxMinor: Long = 0L,
    val totalMinor: Long,
    val validUntil: Long = System.currentTimeMillis() + 7L * 86_400_000L,
    val status: String = "DRAFT", // DRAFT, SENT, CONVERTED, EXPIRED
    val convertedSaleId: String? = null,
    val notes: String = "",
    val createdBy: String,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val syncStatus: String = "PENDING"
)

@Entity(
    tableName = "sync_queue",
    indices = [Index(value = ["businessId"]), Index(value = ["status"])]
)
data class SyncQueueEntity(
    @PrimaryKey val id: String,
    val businessId: String,
    val tableName: String,
    val recordId: String,
    val operation: String, // UPSERT, DELETE
    val payloadJson: String,
    val status: String = "PENDING", // PENDING, IN_PROGRESS, SYNCED, FAILED, CONFLICT
    val retryCount: Int = 0,
    val lastError: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis()
)
