package com.example.worker

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.example.R
import com.example.core.security.SecurityUtils
import com.example.data.local.IbKhaDatabase
import com.example.data.local.UserPreferencesStore
import com.example.data.local.entity.NotificationEntity
import com.example.data.remote.FirestoreSyncService
import com.example.data.remote.SyncOutcome
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.concurrent.TimeUnit

class SyncWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result {
        val outcome = runSyncPass(applicationContext)
        return when (outcome) {
            is SyncOutcome.Success, SyncOutcome.NotAuthenticatedOfflineMode -> Result.success()
            is SyncOutcome.Failure -> if (runAttemptCount < 3) Result.retry() else Result.failure()
        }
    }

    companion object {
        private const val PERIODIC_WORK_NAME = "ibkhabudget_periodic_sync"
        private const val IMMEDIATE_WORK_NAME = "ibkhabudget_immediate_sync"
        private const val CHANNEL_ID = "ibkhabudget_alerts"
        private val syncMutex = Mutex()
        private val immediateScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

        fun schedulePeriodicSync(context: Context) {
            runCatching {
                val constraints = Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build()
                val request = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES)
                    .setConstraints(constraints)
                    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                    .build()
                WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                    PERIODIC_WORK_NAME,
                    ExistingPeriodicWorkPolicy.KEEP,
                    request
                )
            }
        }

        fun enqueueImmediateSync(context: Context) {
            val appCtx = context.applicationContext
            immediateScope.launch {
                runCatching { runSyncPass(appCtx) }
            }
            runCatching {
                val constraints = Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build()
                val request = OneTimeWorkRequestBuilder<SyncWorker>()
                    .setConstraints(constraints)
                    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
                    .build()
                WorkManager.getInstance(appCtx).enqueueUniqueWork(
                    IMMEDIATE_WORK_NAME,
                    ExistingWorkPolicy.REPLACE,
                    request
                )
            }
        }

        private fun collectionPriority(tableName: String): Int = when (tableName) {
            "businesses" -> 0
            "branches", "business_settings", "business_members", "categories",
            "expense_categories", "customers", "suppliers" -> 1
            "products", "purchases", "sales", "expenses" -> 2
            else -> 3
        }

        suspend fun runSyncPass(context: Context): SyncOutcome = syncMutex.withLock {
            val appCtx = context.applicationContext
            runCatching {
                if (FirebaseApp.getApps(appCtx).isEmpty()) {
                    FirebaseApp.initializeApp(appCtx)
                }
            }
            val firebaseUser = runCatching { Firebase.auth.currentUser }.getOrNull()
                ?: return@withLock SyncOutcome.NotAuthenticatedOfflineMode

            val uid = firebaseUser.uid
            val db = IbKhaDatabase.getInstance(appCtx)
            val prefsStore = UserPreferencesStore(appCtx)
            val prefs = prefsStore.preferencesFlow.first()
            val authDao = db.authBusinessDao()
            val govDao = db.governanceSyncDao()
            val firestore = FirebaseFirestore.getInstance(
                context.applicationContext.getString(R.string.firestore_database_id)
            )
            val syncService = FirestoreSyncService(db, firestore)

            syncService.syncUserProfileAndEnsureFreeSub(firebaseUser)
                .onSuccess { suspended -> prefsStore.setAccountSuspended(suspended) }

            val userEmail = (authDao.getUserById(uid)?.email ?: firebaseUser.email.orEmpty()).trim().lowercase()
            val accessibleBizMap = authDao.getAccessibleBusinesses(uid, userEmail).associateBy { it.id }

            val pending = govDao.getPendingSyncItems()
                .sortedWith(compareBy({ collectionPriority(it.tableName) }, { it.createdAt }))
            var syncedCount = 0
            var lastError: String? = null

            for (item in pending) {
                val biz = authDao.getBusiness(item.businessId) ?: accessibleBizMap[item.businessId]
                val belongsToCurrentUser = when {
                    biz != null -> biz.ownerUserId == uid || accessibleBizMap.containsKey(biz.id)
                    item.tableName == "subscription_payments" -> item.businessId == uid
                    else -> false
                }
                if (!belongsToCurrentUser) continue
                val effectiveOwnerId = biz?.ownerUserId ?: uid

                govDao.updateSyncItem(item.copy(status = "IN_PROGRESS", updatedAt = System.currentTimeMillis()))
                val result = syncService.pushSyncQueueItem(item, effectiveOwnerId)
                if (result.isSuccess) {
                    govDao.updateSyncItem(
                        item.copy(
                            status = "SYNCED",
                            lastError = null,
                            updatedAt = System.currentTimeMillis()
                        )
                    )
                    if (item.tableName == "businesses" && item.operation != "DELETE") {
                        authDao.getBusiness(item.recordId)?.let { existingBiz ->
                            if (existingBiz.syncStatus != "SYNCED") {
                                authDao.updateBusiness(existingBiz.copy(syncStatus = "SYNCED"))
                            }
                        }
                    }
                    syncedCount++
                } else {
                    val err = result.exceptionOrNull()?.message ?: "Firestore sync error"
                    lastError = err
                    govDao.updateSyncItem(
                        item.copy(
                            status = "FAILED",
                            retryCount = item.retryCount + 1,
                            lastError = err,
                            updatedAt = System.currentTimeMillis()
                        )
                    )
                }
            }

            val now = System.currentTimeMillis()
            if (lastError == null) {
                runCatching { syncService.pullAllForUser(uid, firebaseUser) }
                prefsStore.setLastSyncedAt(now)
                govDao.pruneSyncedItems(now - 7L * 24 * 60 * 60 * 1000)
                if (syncedCount > 0 && prefs.activeBusinessId != null) {
                    govDao.insertNotification(
                        NotificationEntity(
                            id = SecurityUtils.newUuid(),
                            businessId = prefs.activeBusinessId,
                            type = "SYNC_OK",
                            title = "Cloud Sync Complete",
                            message = "$syncedCount offline record(s) synchronized to Firebase."
                        )
                    )
                    if (prefs.notifySyncStatus) {
                        postLocalNotification(context, "IBKHABUDGET Sync", "$syncedCount record(s) synced to cloud.")
                    }
                }
                return@withLock SyncOutcome.Success(syncedCount)
            }

            if (prefs.activeBusinessId != null) {
                govDao.insertNotification(
                    NotificationEntity(
                        id = SecurityUtils.newUuid(),
                        businessId = prefs.activeBusinessId,
                        type = "SYNC_FAIL",
                        title = "Sync Deferred",
                        message = "Some records are queued offline: $lastError"
                    )
                )
            }
            return@withLock SyncOutcome.Failure(lastError)
        }

        fun postLocalNotification(context: Context, title: String, body: String) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "Business Alerts",
                    NotificationManager.IMPORTANCE_DEFAULT
                )
                nm.createNotificationChannel(channel)
            }
            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(true)
                .build()
            nm.notify((System.currentTimeMillis() % 10000).toInt(), notification)
        }
    }
}
