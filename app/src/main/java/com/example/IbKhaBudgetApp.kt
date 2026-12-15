package com.example

import android.app.Application
import com.example.core.notifications.LocalNotificationHelper
import com.example.di.AppContainer
import com.example.worker.SyncWorker
import com.google.firebase.FirebaseApp

class IbKhaBudgetApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        runCatching {
            if (FirebaseApp.getApps(this).isEmpty()) {
                FirebaseApp.initializeApp(this)
            }
        }
        runCatching { LocalNotificationHelper.ensureChannel(this) }
        container = AppContainer(this)
        runCatching { SyncWorker.schedulePeriodicSync(this) }
    }
}
