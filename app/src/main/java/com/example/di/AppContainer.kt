package com.example.di

import android.content.Context
import com.example.data.local.IbKhaDatabase
import com.example.data.local.UserPreferencesStore
import com.example.data.remote.SupabaseSyncClient
import com.example.data.repository.AuthBusinessRepository
import com.example.data.repository.OperationsRepository

class AppContainer(context: Context) {
    val database: IbKhaDatabase = IbKhaDatabase.getInstance(context)
    val preferencesStore: UserPreferencesStore = UserPreferencesStore(context)
    val supabaseClient: SupabaseSyncClient = SupabaseSyncClient()
    val authBusinessRepository: AuthBusinessRepository = AuthBusinessRepository(database, preferencesStore)
    val operationsRepository: OperationsRepository = OperationsRepository(database)
}
