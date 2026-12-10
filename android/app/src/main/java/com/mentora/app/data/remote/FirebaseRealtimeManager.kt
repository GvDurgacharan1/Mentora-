package com.mentora.app.data.remote

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.firestore.DocumentChange
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration

class FirebaseRealtimeManager(private val context: Context) {
    private val registrations = mutableListOf<ListenerRegistration>()
    private var messageListener: ListenerRegistration? = null

    fun connect(
        userId: String,
        onNotification: (title: String, body: String, type: String) -> Unit,
        onMessageEvent: (conversationId: String) -> Unit,
        onClassChanged: () -> Unit
    ) {
        disconnect()
        if (FirebaseApp.getApps(context).isEmpty()) return
        val db = FirebaseFirestore.getInstance()

        var notifBootstrapped = false
        val notifReg = db.collection("notifications")
            .whereEqualTo("user_id", userId)
            .addSnapshotListener { snap, err ->
                if (err != null || snap == null) return@addSnapshotListener
                if (!notifBootstrapped) {
                    notifBootstrapped = true
                    return@addSnapshotListener
                }
                snap.documentChanges
                    .filter { it.type == DocumentChange.Type.ADDED }
                    .forEach { change ->
                        val title = change.document.getString("title") ?: "MENTORA Notification"
                        val body = change.document.getString("body") ?: "New platform update."
                        val type = change.document.getString("type") ?: "system"
                        onNotification(title, body, type)
                    }
            }
        registrations.add(notifReg)

        var stuConvBootstrapped = false
        val stuConvReg = db.collection("conversations")
            .whereEqualTo("student_id", userId)
            .addSnapshotListener { snap, err ->
                if (err != null || snap == null) return@addSnapshotListener
                if (!stuConvBootstrapped) {
                    stuConvBootstrapped = true
                    return@addSnapshotListener
                }
                snap.documentChanges.forEach { change ->
                    onMessageEvent(change.document.id)
                }
            }
        registrations.add(stuConvReg)

        var tchConvBootstrapped = false
        val tchConvReg = db.collection("conversations")
            .whereEqualTo("teacher_id", userId)
            .addSnapshotListener { snap, err ->
                if (err != null || snap == null) return@addSnapshotListener
                if (!tchConvBootstrapped) {
                    tchConvBootstrapped = true
                    return@addSnapshotListener
                }
                snap.documentChanges.forEach { change ->
                    onMessageEvent(change.document.id)
                }
            }
        registrations.add(tchConvReg)

        var stuClassBootstrapped = false
        val stuClassReg = db.collection("classes")
            .whereEqualTo("student_id", userId)
            .addSnapshotListener { _, err ->
                if (err != null) return@addSnapshotListener
                if (!stuClassBootstrapped) {
                    stuClassBootstrapped = true
                    return@addSnapshotListener
                }
                onClassChanged()
            }
        registrations.add(stuClassReg)

        var tchClassBootstrapped = false
        val tchClassReg = db.collection("classes")
            .whereEqualTo("teacher_id", userId)
            .addSnapshotListener { _, err ->
                if (err != null) return@addSnapshotListener
                if (!tchClassBootstrapped) {
                    tchClassBootstrapped = true
                    return@addSnapshotListener
                }
                onClassChanged()
            }
        registrations.add(tchClassReg)
    }

    fun observeConversationMessages(conversationId: String?, onMessagesChanged: (String) -> Unit) {
        messageListener?.remove()
        messageListener = null
        if (conversationId.isNullOrBlank() || FirebaseApp.getApps(context).isEmpty()) return
        val db = FirebaseFirestore.getInstance()
        var bootstrapped = false
        messageListener = db.collection("messages")
            .whereEqualTo("conversation_id", conversationId)
            .addSnapshotListener { _, err ->
                if (err != null) return@addSnapshotListener
                if (!bootstrapped) {
                    bootstrapped = true
                    return@addSnapshotListener
                }
                onMessagesChanged(conversationId)
            }
    }

    fun disconnect() {
        registrations.forEach { runCatching { it.remove() } }
        registrations.clear()
        runCatching { messageListener?.remove() }
        messageListener = null
    }
}
