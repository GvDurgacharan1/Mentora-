package com.mentora.app

import android.app.Application
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.mentora.app.data.local.SessionManager
import com.mentora.app.data.remote.FirebaseRepository
import com.mentora.app.notifications.NotificationHelper

class MentoraApp : Application() {
    lateinit var sessionManager: SessionManager
        private set
    lateinit var firebaseRepo: FirebaseRepository
        private set

    override fun onCreate() {
        super.onCreate()
        if (
            FirebaseApp.getApps(this).isEmpty() &&
            BuildConfig.FIREBASE_API_KEY.isNotBlank() &&
            BuildConfig.FIREBASE_APP_ID.isNotBlank()
        ) {
            val options = FirebaseOptions.Builder()
                .setProjectId(BuildConfig.FIREBASE_PROJECT_ID.ifBlank { "mentora-883e8" })
                .setApiKey(BuildConfig.FIREBASE_API_KEY)
                .setApplicationId(BuildConfig.FIREBASE_APP_ID)
                .setStorageBucket(BuildConfig.FIREBASE_STORAGE_BUCKET.ifBlank { "mentora-883e8.firebasestorage.app" })
                .apply {
                    if (BuildConfig.FIREBASE_MESSAGING_SENDER_ID.isNotBlank()) {
                        setGcmSenderId(BuildConfig.FIREBASE_MESSAGING_SENDER_ID)
                    }
                }
                .build()
            FirebaseApp.initializeApp(this, options)
        }

        sessionManager = SessionManager(this)
        firebaseRepo = FirebaseRepository(this, sessionManager)
        NotificationHelper.ensureChannel(this)
    }
}
