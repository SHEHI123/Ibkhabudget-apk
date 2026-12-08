package com.example.core.firebase

import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

enum class OperationType {
    CREATE,
    UPDATE,
    DELETE,
    LIST,
    GET,
    WRITE
}

object FirebaseErrorHandler {
    private const val TAG = "FirestoreError"

    fun handleFirestoreError(
        error: Throwable,
        operationType: OperationType,
        path: String?
    ) {
        val currentUser = runCatching { Firebase.auth.currentUser }.getOrNull()
        val providerArray = JsonArray(
            currentUser?.providerData?.map { info ->
                buildJsonObject {
                    put("providerId", info.providerId)
                    put("displayName", info.displayName ?: "")
                    put("email", info.email ?: "")
                    put("photoUrl", info.photoUrl?.toString() ?: "")
                }
            }.orEmpty()
        )
        val payload = buildJsonObject {
            put("error", error.message ?: error.toString())
            put("operationType", operationType.name.lowercase())
            put("path", path ?: "")
            put("authInfo", buildJsonObject {
                put("userId", currentUser?.uid ?: "")
                put("email", currentUser?.email ?: "")
                put("emailVerified", currentUser?.isEmailVerified ?: false)
                put("isAnonymous", currentUser?.isAnonymous ?: false)
                put("tenantId", currentUser?.tenantId ?: "")
                put("providerInfo", providerArray)
            })
        }.toString()
        Log.e(TAG, "Firestore Error: $payload", error)
    }
}
