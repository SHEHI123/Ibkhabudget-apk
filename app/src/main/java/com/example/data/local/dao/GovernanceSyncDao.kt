package com.example.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import com.example.data.local.entity.AuditLogEntity
import com.example.data.local.entity.BranchTransferEntity
import com.example.data.local.entity.CashShiftEntity
import com.example.data.local.entity.NotificationEntity
import com.example.data.local.entity.QuoteEntity
import com.example.data.local.entity.SubscriptionEntity
import com.example.data.local.entity.SubscriptionPaymentEntity
import com.example.data.local.entity.SubscriptionPlanEntity
import com.example.data.local.entity.SyncQueueEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface GovernanceSyncDao {
    // Subscription Plans
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSubscriptionPlans(plans: List<SubscriptionPlanEntity>)

    @Query("SELECT * FROM subscription_plans ORDER BY monthlyPriceMinor ASC")
    fun observeSubscriptionPlans(): Flow<List<SubscriptionPlanEntity>>

    @Query("SELECT * FROM subscription_plans ORDER BY monthlyPriceMinor ASC")
    suspend fun getSubscriptionPlansOnce(): List<SubscriptionPlanEntity>

    // User Subscription
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSubscription(subscription: SubscriptionEntity)

    @Query("SELECT * FROM subscriptions WHERE userId = :userId ORDER BY updatedAt DESC LIMIT 1")
    fun observeSubscriptionForUser(userId: String): Flow<SubscriptionEntity?>

    @Query("SELECT * FROM subscriptions WHERE userId = :userId ORDER BY updatedAt DESC LIMIT 1")
    suspend fun getSubscriptionForUser(userId: String): SubscriptionEntity?

    // Subscription Payments
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSubscriptionPayment(payment: SubscriptionPaymentEntity)

    @Query("SELECT * FROM subscription_payments WHERE userId = :userId ORDER BY createdAt DESC")
    fun observeSubscriptionPayments(userId: String): Flow<List<SubscriptionPaymentEntity>>

    // Notifications
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertNotification(notification: NotificationEntity)

    @Query("SELECT * FROM notifications WHERE businessId = :businessId ORDER BY createdAt DESC LIMIT 100")
    fun observeNotifications(businessId: String): Flow<List<NotificationEntity>>

    @Query("SELECT COUNT(*) FROM notifications WHERE businessId = :businessId AND isRead = 0")
    fun observeUnreadNotificationCount(businessId: String): Flow<Int>

    @Query("UPDATE notifications SET isRead = 1 WHERE id = :notificationId AND businessId = :businessId")
    suspend fun markNotificationRead(notificationId: String, businessId: String)

    @Query("UPDATE notifications SET isRead = 1 WHERE businessId = :businessId")
    suspend fun markAllNotificationsRead(businessId: String)

    // Audit Logs
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAuditLog(log: AuditLogEntity)

    @Query("SELECT * FROM audit_logs WHERE businessId = :businessId ORDER BY createdAt DESC LIMIT 200")
    fun observeAuditLogs(businessId: String): Flow<List<AuditLogEntity>>

    // Branch Transfers
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertBranchTransfer(transfer: BranchTransferEntity)

    @Query("SELECT * FROM branch_transfers WHERE businessId = :businessId ORDER BY createdAt DESC LIMIT 200")
    fun observeBranchTransfers(businessId: String): Flow<List<BranchTransferEntity>>

    // Cash Shifts (Daily Drawer Z-Reports)
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertCashShift(shift: CashShiftEntity)

    @Update
    suspend fun updateCashShift(shift: CashShiftEntity)

    @Query("SELECT * FROM cash_shifts WHERE businessId = :businessId ORDER BY openedAt DESC LIMIT 150")
    fun observeCashShifts(businessId: String): Flow<List<CashShiftEntity>>

    @Query("SELECT * FROM cash_shifts WHERE id = :shiftId AND businessId = :businessId LIMIT 1")
    suspend fun getCashShift(shiftId: String, businessId: String): CashShiftEntity?

    // Proforma Quotes
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertQuote(quote: QuoteEntity)

    @Update
    suspend fun updateQuote(quote: QuoteEntity)

    @Query("SELECT * FROM quotes WHERE businessId = :businessId ORDER BY createdAt DESC LIMIT 200")
    fun observeQuotes(businessId: String): Flow<List<QuoteEntity>>

    @Query("SELECT * FROM quotes WHERE id = :quoteId AND businessId = :businessId LIMIT 1")
    suspend fun getQuote(quoteId: String, businessId: String): QuoteEntity?

    // Sync Queue
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun enqueueSync(item: SyncQueueEntity)

    @Update
    suspend fun updateSyncItem(item: SyncQueueEntity)

    @Query("SELECT * FROM sync_queue WHERE status IN ('PENDING', 'FAILED', 'IN_PROGRESS') ORDER BY createdAt ASC, rowid ASC")
    suspend fun getPendingSyncItems(): List<SyncQueueEntity>

    @Query("SELECT recordId FROM sync_queue WHERE tableName = :tableName AND status IN ('PENDING', 'FAILED', 'IN_PROGRESS')")
    suspend fun getPendingRecordIdsForTable(tableName: String): List<String>

    @Query("SELECT recordId FROM sync_queue WHERE tableName = :tableName AND recordId = :recordId AND status IN ('PENDING', 'FAILED', 'IN_PROGRESS') LIMIT 1")
    suspend fun findActiveSyncRecordId(tableName: String, recordId: String): String?

    @Query("SELECT COUNT(*) FROM sync_queue WHERE businessId = :businessId AND status IN ('PENDING', 'FAILED', 'IN_PROGRESS')")
    fun observePendingSyncCount(businessId: String): Flow<Int>

    @Query("DELETE FROM sync_queue WHERE status = 'SYNCED' AND updatedAt < :olderThan")
    suspend fun pruneSyncedItems(olderThan: Long)
}
