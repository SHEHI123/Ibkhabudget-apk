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
    val provider: String, // PAYSTACK, FLUTTERWAVE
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
