package com.example.di

import android.content.Context
import com.example.data.local.IbKhaDatabase
import com.example.data.local.UserPreferencesStore
import com.example.data.remote.SupabaseSyncClient
import com.example.data.repository.AuthBusinessRepository
import com.example.data.repository.OperationsRepository
import com.example.worker.SyncWorker

class AppContainer(context: Context) {
    private val appContext = context.applicationContext
    val database: IbKhaDatabase = IbKhaDatabase.getInstance(appContext)
    val preferencesStore: UserPreferencesStore = UserPreferencesStore(appContext)
    val supabaseClient: SupabaseSyncClient = SupabaseSyncClient()
    private val scheduleCloudSync: () -> Unit = { SyncWorker.enqueueImmediateSync(appContext) }
    val authBusinessRepository: AuthBusinessRepository = AuthBusinessRepository(
        db = database,
        prefs = preferencesStore,
        syncClient = supabaseClient,
        onScheduleSync = scheduleCloudSync
    )
    val operationsRepository: OperationsRepository = OperationsRepository(
        db = database,
        onScheduleSync = scheduleCloudSync
    )
}
