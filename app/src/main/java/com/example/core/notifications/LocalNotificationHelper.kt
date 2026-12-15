package com.example.core.notifications

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.example.MainActivity
import com.example.R

object LocalNotificationHelper {
    const val CHANNEL_ID = "ibkha_transactions"
    const val ADMIN_CHANNEL_ID = "ibkha_admin_broadcasts"

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            if (manager.getNotificationChannel(CHANNEL_ID) == null) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "Transaction & Stock Alerts",
                    NotificationManager.IMPORTANCE_DEFAULT
                ).apply {
                    description = "Alerts for completed sales, reversals, purchases, debt payments, expenses, and low stock."
                }
                manager.createNotificationChannel(channel)
            }
            if (manager.getNotificationChannel(ADMIN_CHANNEL_ID) == null) {
                val adminChannel = NotificationChannel(
                    ADMIN_CHANNEL_ID,
                    "Platform Updates & Broadcasts",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Important announcements, feature releases, and alerts from IBKHABUDGET."
                    enableVibration(true)
                }
                manager.createNotificationChannel(adminChannel)
            }
        }
    }

    fun hasNotificationPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    fun showTransactionAlert(
        context: Context,
        title: String,
        message: String,
        notificationId: Int = (System.currentTimeMillis() % Int.MAX_VALUE).toInt()
    ) {
        showNotification(
            context = context,
            channelId = CHANNEL_ID,
            title = title,
            message = message,
            priority = NotificationCompat.PRIORITY_DEFAULT,
            notificationId = notificationId
        )
    }

    fun showAdminBroadcast(
        context: Context,
        title: String,
        message: String,
        notificationId: Int = (System.currentTimeMillis() % Int.MAX_VALUE).toInt()
    ) {
        showNotification(
            context = context,
            channelId = ADMIN_CHANNEL_ID,
            title = title,
            message = message,
            priority = NotificationCompat.PRIORITY_HIGH,
            notificationId = notificationId
        )
    }

    private fun showNotification(
        context: Context,
        channelId: String,
        title: String,
        message: String,
        priority: Int,
        notificationId: Int
    ) {
        if (!hasNotificationPermission(context)) return
        ensureChannel(context)
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return

        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            notificationId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.mipmap.ic_launcher_round)
            .setContentTitle(title)
            .setContentText(message)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message))
            .setPriority(priority)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        runCatching { manager.notify(notificationId, notification) }
    }
}
