package com.example.di

import android.content.Context
import com.example.R
import com.example.data.local.IbKhaDatabase
import com.example.data.local.UserPreferencesStore
import com.example.data.remote.FirestoreSyncService
import com.example.data.repository.AuthBusinessRepository
import com.example.data.repository.OperationsRepository
import com.example.worker.SyncWorker
import com.google.firebase.FirebaseApp
import com.google.firebase.firestore.FirebaseFirestore

class AppContainer(context: Context) {
    private val appContext = context.applicationContext
    val database: IbKhaDatabase = IbKhaDatabase.getInstance(appContext)
    val preferencesStore: UserPreferencesStore = UserPreferencesStore(appContext)

    val firestore: FirebaseFirestore by lazy {
        if (FirebaseApp.getApps(appContext).isEmpty()) {
            FirebaseApp.initializeApp(appContext)
        }
        FirebaseFirestore.getInstance(
            appContext.getString(R.string.firestore_database_id)
        )
    }

    val firestoreSyncService: FirestoreSyncService? by lazy {
        runCatching {
            FirestoreSyncService(
                db = database,
                firestore = firestore
            )
        }.getOrNull()
    }

    private val scheduleCloudSync: () -> Unit = { SyncWorker.enqueueImmediateSync(appContext) }
    val authBusinessRepository: AuthBusinessRepository by lazy {
        AuthBusinessRepository(
            db = database,
            prefs = preferencesStore,
            firestoreSync = firestoreSyncService,
            onScheduleSync = scheduleCloudSync
        )
    }
    val operationsRepository: OperationsRepository by lazy {
        OperationsRepository(
            db = database,
            onScheduleSync = scheduleCloudSync
        )
    }
}
