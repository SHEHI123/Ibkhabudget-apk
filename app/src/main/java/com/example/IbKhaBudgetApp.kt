package com.example

import android.app.Application
import com.example.di.AppContainer
import com.example.worker.SyncWorker

class IbKhaBudgetApp : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
        runCatching { SyncWorker.schedulePeriodicSync(this) }
    }
}
