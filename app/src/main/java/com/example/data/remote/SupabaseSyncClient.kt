package com.example.data.remote

import com.example.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

sealed class SyncOutcome {
    data class Success(val syncedCount: Int) : SyncOutcome()
    data object NotConfiguredOfflineMode : SyncOutcome()
    data class Failure(val reason: String) : SyncOutcome()
}

class SupabaseSyncClient {
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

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
                    Result.failure(IllegalStateException("HTTP ${response.code}: ${response.message}"))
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

    suspend fun signUpAuth(email: String, password: String, fullName: String): Result<String?> =
        withContext(Dispatchers.IO) {
            if (!isConfigured()) return@withContext Result.success(null)
            val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
            val anonKey = BuildConfig.SUPABASE_ANON_KEY
            val body = buildJsonObject {
                put("email", email.trim())
                put("password", password)
                put("data", buildJsonObject { put("full_name", fullName.trim()) })
            }.toString()
            val request = Request.Builder()
                .url("$baseUrl/auth/v1/signup")
                .addHeader("apikey", anonKey)
                .addHeader("Content-Type", "application/json")
                .post(body.toRequestBody(jsonMediaType))
                .build()
            try {
                client.newCall(request).execute().use { response ->
                    if (response.isSuccessful) Result.success(response.body?.string())
                    else Result.failure(IllegalStateException("Supabase signup ${response.code}"))
                }
            } catch (e: Exception) {
                Result.failure(e)
            }
        }

    companion object {
        fun isoTimestamp(epochMillis: Long): String {
            val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            sdf.timeZone = TimeZone.getTimeZone("UTC")
            return sdf.format(Date(epochMillis))
        }
    }
}
