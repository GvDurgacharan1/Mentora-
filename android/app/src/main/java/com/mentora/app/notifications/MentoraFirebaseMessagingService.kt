package com.mentora.app.notifications

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.mentora.app.data.local.SessionManager

class MentoraFirebaseMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        super.onNewToken(token)
        SessionManager(applicationContext).setFcmToken(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        NotificationHelper.ensureChannel(applicationContext)
        val title = message.notification?.title
            ?: message.data["title"]
            ?: "MENTORA Update"
        val body = message.notification?.body
            ?: message.data["body"]
            ?: "You have a new update in your classroom or schedule."
        NotificationHelper.showLocalNotification(
            applicationContext,
            title,
            body,
            (System.currentTimeMillis() % 100000).toInt()
        )
    }
}
