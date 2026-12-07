package com.example.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "ibkhabudget_prefs")

data class AppPreferences(
    val onboardingCompleted: Boolean = false,
    val currentUserId: String? = null,
    val activeBusinessId: String? = null,
    val activeBranchId: String? = null,
    val darkMode: String = "SYSTEM", // SYSTEM, LIGHT, DARK
    val languageCode: String = "en", // en, ha
    val pinLockEnabled: Boolean = false,
    val biometricLockEnabled: Boolean = false,
    val supabaseAccessToken: String? = null,
    val lastSyncedAt: Long = 0L,
    val notifyLowStock: Boolean = true,
    val notifyOverdueDebt: Boolean = true,
    val notifySyncStatus: Boolean = true
)

class UserPreferencesStore(private val context: Context) {
    private object Keys {
        val ONBOARDING_DONE = booleanPreferencesKey("onboarding_done")
        val CURRENT_USER_ID = stringPreferencesKey("current_user_id")
        val ACTIVE_BUSINESS_ID = stringPreferencesKey("active_business_id")
        val ACTIVE_BRANCH_ID = stringPreferencesKey("active_branch_id")
        val DARK_MODE = stringPreferencesKey("dark_mode")
        val LANGUAGE_CODE = stringPreferencesKey("language_code")
        val PIN_LOCK = booleanPreferencesKey("pin_lock")
        val BIOMETRIC_LOCK = booleanPreferencesKey("biometric_lock")
        val SUPABASE_TOKEN = stringPreferencesKey("supabase_token")
        val LAST_SYNCED_AT = longPreferencesKey("last_synced_at")
        val NOTIFY_LOW_STOCK = booleanPreferencesKey("notify_low_stock")
        val NOTIFY_OVERDUE_DEBT = booleanPreferencesKey("notify_overdue_debt")
        val NOTIFY_SYNC = booleanPreferencesKey("notify_sync")
    }

    val preferencesFlow: Flow<AppPreferences> = context.dataStore.data.map { prefs ->
        AppPreferences(
            onboardingCompleted = prefs[Keys.ONBOARDING_DONE] ?: false,
            currentUserId = prefs[Keys.CURRENT_USER_ID],
            activeBusinessId = prefs[Keys.ACTIVE_BUSINESS_ID],
            activeBranchId = prefs[Keys.ACTIVE_BRANCH_ID],
            darkMode = prefs[Keys.DARK_MODE] ?: "SYSTEM",
            languageCode = prefs[Keys.LANGUAGE_CODE] ?: "en",
            pinLockEnabled = prefs[Keys.PIN_LOCK] ?: false,
            biometricLockEnabled = prefs[Keys.BIOMETRIC_LOCK] ?: false,
            supabaseAccessToken = prefs[Keys.SUPABASE_TOKEN],
            lastSyncedAt = prefs[Keys.LAST_SYNCED_AT] ?: 0L,
            notifyLowStock = prefs[Keys.NOTIFY_LOW_STOCK] ?: true,
            notifyOverdueDebt = prefs[Keys.NOTIFY_OVERDUE_DEBT] ?: true,
            notifySyncStatus = prefs[Keys.NOTIFY_SYNC] ?: true
        )
    }

    suspend fun setOnboardingCompleted(completed: Boolean) {
        context.dataStore.edit { it[Keys.ONBOARDING_DONE] = completed }
    }

    suspend fun setSession(userId: String?, accessToken: String? = null) {
        context.dataStore.edit { prefs ->
            if (userId == null) {
                prefs.remove(Keys.CURRENT_USER_ID)
                prefs.remove(Keys.ACTIVE_BUSINESS_ID)
                prefs.remove(Keys.ACTIVE_BRANCH_ID)
                prefs.remove(Keys.SUPABASE_TOKEN)
            } else {
                prefs[Keys.CURRENT_USER_ID] = userId
                if (accessToken != null) prefs[Keys.SUPABASE_TOKEN] = accessToken
            }
        }
    }

    suspend fun setActiveBusiness(businessId: String, branchId: String?) {
        context.dataStore.edit { prefs ->
            prefs[Keys.ACTIVE_BUSINESS_ID] = businessId
            if (branchId != null) prefs[Keys.ACTIVE_BRANCH_ID] = branchId
        }
    }

    suspend fun setDarkMode(mode: String) {
        context.dataStore.edit { it[Keys.DARK_MODE] = mode }
    }

    suspend fun setLanguage(code: String) {
        context.dataStore.edit { it[Keys.LANGUAGE_CODE] = code }
    }

    suspend fun setSecurityLocks(pinEnabled: Boolean, biometricEnabled: Boolean) {
        context.dataStore.edit {
            it[Keys.PIN_LOCK] = pinEnabled
            it[Keys.BIOMETRIC_LOCK] = biometricEnabled
        }
    }

    suspend fun setNotificationPrefs(lowStock: Boolean, overdueDebt: Boolean, syncStatus: Boolean) {
        context.dataStore.edit {
            it[Keys.NOTIFY_LOW_STOCK] = lowStock
            it[Keys.NOTIFY_OVERDUE_DEBT] = overdueDebt
            it[Keys.NOTIFY_SYNC] = syncStatus
        }
    }

    suspend fun setLastSyncedAt(timestamp: Long) {
        context.dataStore.edit { it[Keys.LAST_SYNCED_AT] = timestamp }
    }
}
