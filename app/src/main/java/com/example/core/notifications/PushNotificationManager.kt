package com.example.core.notifications

import android.content.Context
import android.util.Log
import com.example.IbKhaBudgetApp
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext

object PushNotificationManager {
    private const val TAG = "PushNotificationMgr"
    private const val TOPIC_ALL = "ibkhabudget_all"
    private const val TOPIC_FREE = "ibkhabudget_free"
    private const val TOPIC_PAID = "ibkhabudget_paid"

    suspend fun registerCurrentDevice(
        firestore: FirebaseFirestore,
        userId: String,
        planCode: String?
    ) = withContext(Dispatchers.IO) {
        if (userId.isBlank()) return@withContext
        val messaging = runCatching { FirebaseMessaging.getInstance() }.getOrNull() ?: return@withContext

        runCatching { messaging.subscribeToTopic(TOPIC_ALL).await() }
        val isPaid = !planCode.isNullOrBlank() && !planCode.equals("FREE", ignoreCase = true)
        if (isPaid) {
            runCatching { messaging.subscribeToTopic(TOPIC_PAID).await() }
            runCatching { messaging.unsubscribeFromTopic(TOPIC_FREE).await() }
        } else {
            runCatching { messaging.subscribeToTopic(TOPIC_FREE).await() }
            runCatching { messaging.unsubscribeFromTopic(TOPIC_PAID).await() }
        }

        val token = runCatching { messaging.token.await() }.getOrNull()?.trim().orEmpty()
        if (token.isNotBlank()) {
            persistTokenToUserDoc(firestore, userId, token)
        }
    }

    suspend fun saveTokenForCurrentUser(context: Context, token: String) = withContext(Dispatchers.IO) {
        val clean = token.trim()
        if (clean.isBlank()) return@withContext
        val app = context.applicationContext as? IbKhaBudgetApp ?: return@withContext
        val uid = runCatching { Firebase.auth.currentUser?.uid }.getOrNull().orEmpty()
        if (uid.isBlank()) return@withContext
        persistTokenToUserDoc(app.container.firestore, uid, clean)
    }

    private suspend fun persistTokenToUserDoc(
        firestore: FirebaseFirestore,
        userId: String,
        token: String
    ) {
        runCatching {
            val userRef = firestore.collection("users").document(userId)
            val snap = userRef.get().await()
            if (!snap.exists()) return@runCatching
            userRef.update(
                mapOf(
                    "fcmToken" to token.take(4096),
                    "fcmTokens" to FieldValue.arrayUnion(token.take(4096)),
                    "fcmPlatform" to "ANDROID",
                    "fcmUpdatedAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }.onFailure { err ->
            Log.w(TAG, "Could not persist FCM token for $userId: ${err.message}")
        }
    }
}
