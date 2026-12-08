package com.example.data.remote

import com.example.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.TimeUnit

sealed class SyncOutcome {
    data class Success(val syncedCount: Int) : SyncOutcome()
    data object NotConfiguredOfflineMode : SyncOutcome()
    data class Failure(val reason: String) : SyncOutcome()
}

data class SupabaseAuthSession(
    val userId: String,
    val accessToken: String?,
    val emailVerified: Boolean
)

class SupabaseSyncClient {
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    private val jsonParser = Json { ignoreUnknownKeys = true }

    fun isConfigured(): Boolean {
        val url = BuildConfig.SUPABASE_URL
        val key = BuildConfig.SUPABASE_ANON_KEY
        return url.startsWith("https://") &&
            !url.contains("YOUR_PROJECT_ID") &&
            key.isNotBlank() &&
            !key.contains("YOUR_SUPABASE_ANON_KEY")
    }

    suspend fun upsertRecord(
        tableName: String,
        payloadJson: String,
        accessToken: String?
    ): Result<Unit> = withContext(Dispatchers.IO) {
        if (!isConfigured()) {
            return@withContext Result.failure(IllegalStateException("Supabase not configured; staying in offline mode"))
        }
        val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
        val anonKey = BuildConfig.SUPABASE_ANON_KEY
        val bearer = accessToken?.takeIf { it.isNotBlank() } ?: anonKey

        val request = Request.Builder()
            .url("$baseUrl/rest/v1/$tableName?on_conflict=id")
            .addHeader("apikey", anonKey)
            .addHeader("Authorization", "Bearer $bearer")
            .addHeader("Content-Type", "application/json")
            .addHeader("Prefer", "resolution=merge-duplicates,return=minimal")
            .post(payloadJson.toRequestBody(jsonMediaType))
            .build()

        return@withContext try {
            client.newCall(request).execute().use { response ->
                if (response.isSuccessful) {
                    Result.success(Unit)
                } else {
                    val errBody = response.body?.string()?.take(200).orEmpty()
                    Result.failure(IllegalStateException("HTTP ${response.code}: $errBody"))
                }
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun deleteRecord(
        tableName: String,
        recordId: String,
        accessToken: String?
    ): Result<Unit> = withContext(Dispatchers.IO) {
        if (!isConfigured()) {
            return@withContext Result.failure(IllegalStateException("Supabase not configured; staying in offline mode"))
        }
        val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
        val anonKey = BuildConfig.SUPABASE_ANON_KEY
        val bearer = accessToken?.takeIf { it.isNotBlank() } ?: anonKey

        val request = Request.Builder()
            .url("$baseUrl/rest/v1/$tableName?id=eq.$recordId")
            .addHeader("apikey", anonKey)
            .addHeader("Authorization", "Bearer $bearer")
            .delete()
            .build()

        return@withContext try {
            client.newCall(request).execute().use { response ->
                if (response.isSuccessful) {
                    Result.success(Unit)
                } else {
                    Result.failure(IllegalStateException("HTTP ${response.code}: ${response.message}"))
                }
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun fetchTableRows(
        tableName: String,
        filterQuery: String = "",
        accessToken: String? = null
    ): Result<JsonArray> = withContext(Dispatchers.IO) {
        if (!isConfigured()) {
            return@withContext Result.failure(IllegalStateException("Supabase not configured"))
        }
        val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
        val anonKey = BuildConfig.SUPABASE_ANON_KEY
        val bearer = accessToken?.takeIf { it.isNotBlank() } ?: anonKey
        val query = if (filterQuery.isNotBlank()) "select=*&$filterQuery" else "select=*"

        val request = Request.Builder()
            .url("$baseUrl/rest/v1/$tableName?$query")
            .addHeader("apikey", anonKey)
            .addHeader("Authorization", "Bearer $bearer")
            .get()
            .build()

        return@withContext try {
            client.newCall(request).execute().use { response ->
                val raw = response.body?.string().orEmpty()
                if (response.isSuccessful) {
                    val arr = if (raw.isBlank()) JsonArray(emptyList()) else jsonParser.parseToJsonElement(raw).jsonArray
                    Result.success(arr)
                } else {
                    Result.failure(IllegalStateException("HTTP ${response.code}: ${raw.take(200)}"))
                }
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun signUpAuth(
        email: String,
        password: String,
        fullName: String,
        phone: String = ""
    ): Result<SupabaseAuthSession?> = withContext(Dispatchers.IO) {
        if (!isConfigured()) return@withContext Result.success(null)
        val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
        val anonKey = BuildConfig.SUPABASE_ANON_KEY
        val body = buildJsonObject {
            put("email", email.trim())
            put("password", password)
            put("data", buildJsonObject {
                put("full_name", fullName.trim())
                put("phone", phone.trim())
            })
        }.toString()
        val request = Request.Builder()
            .url("$baseUrl/auth/v1/signup")
            .addHeader("apikey", anonKey)
            .addHeader("Content-Type", "application/json")
            .post(body.toRequestBody(jsonMediaType))
            .build()
        try {
            client.newCall(request).execute().use { response ->
                val raw = response.body?.string().orEmpty()
                if (response.isSuccessful && raw.isNotBlank()) {
                    parseAuthSession(raw)?.let { return@withContext Result.success(it) }
                }
                if (response.code == 400 || response.code == 422) {
                    return@withContext signInAuth(email, password)
                }
                Result.failure(IllegalStateException("Supabase signup ${response.code}"))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun signInAuth(email: String, password: String): Result<SupabaseAuthSession?> =
        withContext(Dispatchers.IO) {
            if (!isConfigured()) return@withContext Result.success(null)
            val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
            val anonKey = BuildConfig.SUPABASE_ANON_KEY
            val body = buildJsonObject {
                put("email", email.trim())
                put("password", password)
            }.toString()
            val request = Request.Builder()
                .url("$baseUrl/auth/v1/token?grant_type=password")
                .addHeader("apikey", anonKey)
                .addHeader("Content-Type", "application/json")
                .post(body.toRequestBody(jsonMediaType))
                .build()
            try {
                client.newCall(request).execute().use { response ->
                    val raw = response.body?.string().orEmpty()
                    if (response.isSuccessful && raw.isNotBlank()) {
                        parseAuthSession(raw)?.let { return@withContext Result.success(it) }
                    }
                    Result.failure(IllegalStateException("Supabase login ${response.code}"))
                }
            } catch (e: Exception) {
                Result.failure(e)
            }
        }

    suspend fun recoverPasswordAuth(email: String): Result<Unit> = withContext(Dispatchers.IO) {
        if (!isConfigured()) return@withContext Result.success(Unit)
        val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
        val anonKey = BuildConfig.SUPABASE_ANON_KEY
        val body = buildJsonObject { put("email", email.trim()) }.toString()
        val request = Request.Builder()
            .url("$baseUrl/auth/v1/recover")
            .addHeader("apikey", anonKey)
            .addHeader("Content-Type", "application/json")
            .post(body.toRequestBody(jsonMediaType))
            .build()
        try {
            client.newCall(request).execute().use { response ->
                if (response.isSuccessful) Result.success(Unit)
                else Result.failure(IllegalStateException("Recovery request failed (${response.code})"))
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun upsertUserProfile(
        userId: String,
        fullName: String,
        email: String,
        phone: String,
        emailVerified: Boolean,
        accessToken: String?
    ): Result<Unit> {
        val payload = buildJsonObject {
            put("id", userId)
            put("full_name", fullName)
            put("email", email)
            put("phone", phone)
            put("email_verified", emailVerified)
            put("is_suspended", false)
        }.toString()
        return upsertRecord("users", payload, accessToken)
    }

    suspend fun upsertFreeSubscription(
        subscriptionId: String,
        userId: String,
        renewsAtMillis: Long,
        accessToken: String?
    ): Result<Unit> {
        val payload = buildJsonObject {
            put("id", subscriptionId)
            put("user_id", userId)
            put("plan_code", "FREE")
            put("billing_cycle", "MONTHLY")
            put("status", "ACTIVE")
            put("renews_at", isoTimestamp(renewsAtMillis))
        }.toString()
        return upsertRecord("subscriptions", payload, accessToken)
    }

    suspend fun upsertSubscriptionPaymentPending(
        paymentId: String,
        userId: String,
        subscriptionId: String,
        planCode: String,
        billingCycle: String,
        amountMinor: Long,
        provider: String,
        reference: String,
        accessToken: String?
    ): Result<Unit> {
        val payload = buildJsonObject {
            put("id", paymentId)
            put("user_id", userId)
            put("subscription_id", subscriptionId)
            put("plan_code", planCode)
            put("billing_cycle", billingCycle)
            put("amount_minor", amountMinor)
            put("provider", provider)
            put("reference", reference)
            put("verification_status", "PENDING_WEBHOOK")
        }.toString()
        return upsertRecord("subscription_payments", payload, accessToken)
    }

    private fun parseAuthSession(rawJson: String): SupabaseAuthSession? {
        return runCatching {
            val root = jsonParser.parseToJsonElement(rawJson).jsonObject
            val accessToken = root["access_token"]?.jsonPrimitive?.content
            val userObj = root["user"]?.jsonObject ?: root
            val userId = userObj["id"]?.jsonPrimitive?.content ?: return null
            val emailConfirmed = userObj["email_confirmed_at"]?.jsonPrimitive?.content?.isNotBlank() == true ||
                userObj["confirmed_at"]?.jsonPrimitive?.content?.isNotBlank() == true ||
                userObj["email_verified"]?.jsonPrimitive?.booleanOrNull == true
            SupabaseAuthSession(
                userId = userId,
                accessToken = accessToken,
                emailVerified = emailConfirmed
            )
        }.getOrNull()
    }

    companion object {
        fun isoTimestamp(epochMillis: Long): String {
            val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            sdf.timeZone = TimeZone.getTimeZone("UTC")
            return sdf.format(Date(epochMillis))
        }

        fun parseIsoMillis(raw: String?): Long? {
            if (raw.isNullOrBlank()) return null
            val normalized = raw.trim()
                .replace("+00:00", "Z")
                .replace(Regex("\\.\\d+(?=Z$)"), "")
            val patterns = listOf(
                "yyyy-MM-dd'T'HH:mm:ss'Z'",
                "yyyy-MM-dd'T'HH:mm:ss",
                "yyyy-MM-dd HH:mm:ss"
            )
            for (pattern in patterns) {
                val parsed = runCatching {
                    SimpleDateFormat(pattern, Locale.US).apply {
                        timeZone = TimeZone.getTimeZone("UTC")
                    }.parse(normalized)?.time
                }.getOrNull()
                if (parsed != null) return parsed
            }
            return runCatching {
                SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSZ", Locale.US).parse(raw.trim())?.time
            }.getOrNull()
        }

        fun isUuid(value: String?): Boolean {
            if (value.isNullOrBlank()) return false
            return runCatching { UUID.fromString(value) }.isSuccess
        }
    }
}
