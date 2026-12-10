package com.example.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "ibkhabudget_prefs")

data class AppPreferences(
    val onboardingCompleted: Boolean = false,
    val currentUserId: String? = null,
    val accountSetupCompletedUid: String? = null,
    val activeBusinessId: String? = null,
    val activeBranchId: String? = null,
    val darkMode: String = "SYSTEM", // SYSTEM, LIGHT, DARK
    val languageCode: String = "en", // en, ha
    val pinLockEnabled: Boolean = false,
    val biometricLockEnabled: Boolean = false,
    val accountSuspended: Boolean = false,
    val lastSyncedAt: Long = 0L,
    val notifyLowStock: Boolean = true,
    val notifyOverdueDebt: Boolean = true,
    val notifySyncStatus: Boolean = true,
    val notifyTransactions: Boolean = true,
    val exportMonthKey: String = "",
    val monthlyExportCount: Int = 0,
    val paymentApiBaseUrl: String = ""
) {
    fun currentMonthExportCount(): Int {
        val currentMonth = SimpleDateFormat("yyyy-MM", Locale.US).format(Date())
        return if (exportMonthKey == currentMonth) monthlyExportCount else 0
    }
}

class UserPreferencesStore(private val context: Context) {
    private object Keys {
        val ONBOARDING_DONE = booleanPreferencesKey("onboarding_done")
        val CURRENT_USER_ID = stringPreferencesKey("current_user_id")
        val ACCOUNT_SETUP_UID = stringPreferencesKey("account_setup_uid")
        val ACTIVE_BUSINESS_ID = stringPreferencesKey("active_business_id")
        val ACTIVE_BRANCH_ID = stringPreferencesKey("active_branch_id")
        val DARK_MODE = stringPreferencesKey("dark_mode")
        val LANGUAGE_CODE = stringPreferencesKey("language_code")
        val PIN_LOCK = booleanPreferencesKey("pin_lock")
        val BIOMETRIC_LOCK = booleanPreferencesKey("biometric_lock")
        val ACCOUNT_SUSPENDED = booleanPreferencesKey("account_suspended")
        val LAST_SYNCED_AT = longPreferencesKey("last_synced_at")
        val NOTIFY_LOW_STOCK = booleanPreferencesKey("notify_low_stock")
        val NOTIFY_OVERDUE_DEBT = booleanPreferencesKey("notify_overdue_debt")
        val NOTIFY_SYNC = booleanPreferencesKey("notify_sync")
        val NOTIFY_TRANSACTIONS = booleanPreferencesKey("notify_transactions")
        val EXPORT_MONTH_KEY = stringPreferencesKey("export_month_key")
        val MONTHLY_EXPORT_COUNT = intPreferencesKey("monthly_export_count")
        val PAYMENT_API_BASE_URL = stringPreferencesKey("payment_api_base_url")
    }

    val preferencesFlow: Flow<AppPreferences> = context.dataStore.data.map { prefs ->
        AppPreferences(
            onboardingCompleted = prefs[Keys.ONBOARDING_DONE] ?: false,
            currentUserId = prefs[Keys.CURRENT_USER_ID],
            accountSetupCompletedUid = prefs[Keys.ACCOUNT_SETUP_UID],
            activeBusinessId = prefs[Keys.ACTIVE_BUSINESS_ID],
            activeBranchId = prefs[Keys.ACTIVE_BRANCH_ID],
            darkMode = prefs[Keys.DARK_MODE] ?: "SYSTEM",
            languageCode = prefs[Keys.LANGUAGE_CODE] ?: "en",
            pinLockEnabled = prefs[Keys.PIN_LOCK] ?: false,
            biometricLockEnabled = prefs[Keys.BIOMETRIC_LOCK] ?: false,
            accountSuspended = prefs[Keys.ACCOUNT_SUSPENDED] ?: false,
            lastSyncedAt = prefs[Keys.LAST_SYNCED_AT] ?: 0L,
            notifyLowStock = prefs[Keys.NOTIFY_LOW_STOCK] ?: true,
            notifyOverdueDebt = prefs[Keys.NOTIFY_OVERDUE_DEBT] ?: true,
            notifySyncStatus = prefs[Keys.NOTIFY_SYNC] ?: true,
            notifyTransactions = prefs[Keys.NOTIFY_TRANSACTIONS] ?: true,
            exportMonthKey = prefs[Keys.EXPORT_MONTH_KEY] ?: "",
            monthlyExportCount = prefs[Keys.MONTHLY_EXPORT_COUNT] ?: 0,
            paymentApiBaseUrl = prefs[Keys.PAYMENT_API_BASE_URL] ?: ""
        )
    }

    suspend fun setOnboardingCompleted(completed: Boolean) {
        context.dataStore.edit { it[Keys.ONBOARDING_DONE] = completed }
    }

    suspend fun setAccountSetupCompletedUid(uid: String?) {
        context.dataStore.edit { prefs ->
            if (uid.isNullOrBlank()) prefs.remove(Keys.ACCOUNT_SETUP_UID)
            else prefs[Keys.ACCOUNT_SETUP_UID] = uid
        }
    }

    suspend fun setSession(userId: String?, suspended: Boolean = false) {
        context.dataStore.edit { prefs ->
            if (userId == null) {
                prefs.remove(Keys.CURRENT_USER_ID)
                prefs.remove(Keys.ACTIVE_BUSINESS_ID)
                prefs.remove(Keys.ACTIVE_BRANCH_ID)
                prefs.remove(Keys.ACCOUNT_SUSPENDED)
            } else {
                prefs[Keys.CURRENT_USER_ID] = userId
                prefs[Keys.ACCOUNT_SUSPENDED] = suspended
            }
        }
    }

    suspend fun setAccountSuspended(suspended: Boolean) {
        context.dataStore.edit { it[Keys.ACCOUNT_SUSPENDED] = suspended }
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

    suspend fun setNotificationPrefs(
        lowStock: Boolean,
        overdueDebt: Boolean,
        syncStatus: Boolean,
        transactions: Boolean = true
    ) {
        context.dataStore.edit {
            it[Keys.NOTIFY_LOW_STOCK] = lowStock
            it[Keys.NOTIFY_OVERDUE_DEBT] = overdueDebt
            it[Keys.NOTIFY_SYNC] = syncStatus
            it[Keys.NOTIFY_TRANSACTIONS] = transactions
        }
    }

    suspend fun incrementMonthlyExportCount() {
        val currentMonth = SimpleDateFormat("yyyy-MM", Locale.US).format(Date())
        context.dataStore.edit { prefs ->
            val existingMonth = prefs[Keys.EXPORT_MONTH_KEY] ?: ""
            val currentCount = if (existingMonth == currentMonth) (prefs[Keys.MONTHLY_EXPORT_COUNT] ?: 0) else 0
            prefs[Keys.EXPORT_MONTH_KEY] = currentMonth
            prefs[Keys.MONTHLY_EXPORT_COUNT] = currentCount + 1
        }
    }

    suspend fun setPaymentApiBaseUrl(url: String) {
        context.dataStore.edit { prefs ->
            val clean = url.trim().trimEnd('/')
            if (clean.isBlank()) prefs.remove(Keys.PAYMENT_API_BASE_URL)
            else prefs[Keys.PAYMENT_API_BASE_URL] = clean
        }
    }

    suspend fun setLastSyncedAt(timestamp: Long) {
        context.dataStore.edit { it[Keys.LAST_SYNCED_AT] = timestamp }
    }
}
