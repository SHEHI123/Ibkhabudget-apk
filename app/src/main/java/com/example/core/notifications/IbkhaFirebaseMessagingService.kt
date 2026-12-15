package com.example.core.notifications

import com.example.IbKhaBudgetApp
import com.example.data.local.entity.NotificationEntity
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class IbkhaFirebaseMessagingService : FirebaseMessagingService() {

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        serviceScope.launch {
            PushNotificationManager.saveTokenForCurrentUser(applicationContext, token)
        }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        val title = message.notification?.title?.takeIf { it.isNotBlank() }
            ?: message.data["title"]?.takeIf { it.isNotBlank() }
            ?: "IBKHABUDGET Update"
        val body = message.notification?.body?.takeIf { it.isNotBlank() }
            ?: message.data["body"]?.takeIf { it.isNotBlank() }
            ?: message.data["message"]?.takeIf { it.isNotBlank() }
            ?: return
        val annId = message.data["announcementId"]
            ?: message.messageId
            ?: System.currentTimeMillis().toString()

        LocalNotificationHelper.showAdminBroadcast(
            context = applicationContext,
            title = title,
            message = body,
            notificationId = ("fcm_$annId").hashCode()
        )

        serviceScope.launch {
            val app = applicationContext as? IbKhaBudgetApp ?: return@launch
            val bizId = app.container.preferencesStore.preferencesFlow.first().activeBusinessId
            if (!bizId.isNullOrBlank()) {
                runCatching {
                    app.container.database.governanceSyncDao().insertNotification(
                        NotificationEntity(
                            id = "ann_$annId",
                            businessId = bizId,
                            type = "ADMIN_ANNOUNCEMENT",
                            title = title,
                            message = body,
                            referenceId = annId,
                            isRead = false
                        )
                    )
                }
            }
        }
    }
}
