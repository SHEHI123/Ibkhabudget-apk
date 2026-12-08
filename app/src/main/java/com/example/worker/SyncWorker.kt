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
import com.example.data.remote.SupabaseSyncClient
import com.example.data.remote.SyncOutcome
import kotlinx.coroutines.flow.first
import java.util.concurrent.TimeUnit

class SyncWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result {
        val outcome = runSyncPass(applicationContext)
        return when (outcome) {
            is SyncOutcome.Success, SyncOutcome.NotConfiguredOfflineMode -> Result.success()
            is SyncOutcome.Failure -> if (runAttemptCount < 3) Result.retry() else Result.failure()
        }
    }

    companion object {
        private const val PERIODIC_WORK_NAME = "ibkhabudget_periodic_sync"
        private const val IMMEDIATE_WORK_NAME = "ibkhabudget_immediate_sync"
        private const val CHANNEL_ID = "ibkhabudget_alerts"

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
            runCatching {
                val constraints = Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build()
                val request = OneTimeWorkRequestBuilder<SyncWorker>()
                    .setConstraints(constraints)
                    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
                    .build()
                WorkManager.getInstance(context).enqueueUniqueWork(
                    IMMEDIATE_WORK_NAME,
                    ExistingWorkPolicy.REPLACE,
                    request
                )
            }
        }

        suspend fun runSyncPass(context: Context): SyncOutcome {
            val db = IbKhaDatabase.getInstance(context)
            val prefsStore = UserPreferencesStore(context)
            val prefs = prefsStore.preferencesFlow.first()
            val govDao = db.governanceSyncDao()
            val syncClient = SupabaseSyncClient()

            if (!syncClient.isConfigured()) {
                return SyncOutcome.NotConfiguredOfflineMode
            }

            val pending = govDao.getPendingSyncItems()
            var syncedCount = 0
            var lastError: String? = null

            for (item in pending) {
                govDao.updateSyncItem(item.copy(status = "IN_PROGRESS", updatedAt = System.currentTimeMillis()))
                val result = if (item.operation == "DELETE") {
                    syncClient.deleteRecord(
                        tableName = item.tableName,
                        recordId = item.recordId,
                        accessToken = prefs.supabaseAccessToken
                    )
                } else {
                    syncClient.upsertRecord(
                        tableName = item.tableName,
                        payloadJson = item.payloadJson,
                        accessToken = prefs.supabaseAccessToken
                    )
                }
                if (result.isSuccess) {
                    govDao.updateSyncItem(
                        item.copy(
                            status = "SYNCED",
                            lastError = null,
                            updatedAt = System.currentTimeMillis()
                        )
                    )
                    syncedCount++
                } else {
                    val err = result.exceptionOrNull()?.message ?: "Sync error"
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
                val uid = prefs.currentUserId
                val token = prefs.supabaseAccessToken
                if (!uid.isNullOrBlank() && !token.isNullOrBlank()) {
                    runCatching {
                        com.example.data.remote.SupabaseCloudRestore(db, syncClient).pullAllForUser(uid, token)
                    }
                }
                prefsStore.setLastSyncedAt(now)
                govDao.pruneSyncedItems(now - 7L * 24 * 60 * 60 * 1000)
                if (syncedCount > 0 && prefs.activeBusinessId != null) {
                    govDao.insertNotification(
                        NotificationEntity(
                            id = SecurityUtils.newUuid(),
                            businessId = prefs.activeBusinessId,
                            type = "SYNC_OK",
                            title = "Cloud Sync Complete",
                            message = "$syncedCount offline record(s) synchronized safely."
                        )
                    )
                    if (prefs.notifySyncStatus) {
                        postLocalNotification(context, "IBKHABUDGET Sync", "$syncedCount record(s) synced to cloud.")
                    }
                }
                return SyncOutcome.Success(syncedCount)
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
            return SyncOutcome.Failure(lastError)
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
