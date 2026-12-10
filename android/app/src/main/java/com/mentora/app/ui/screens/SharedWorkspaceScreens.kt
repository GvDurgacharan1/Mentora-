package com.mentora.app.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.mentora.app.data.model.ConversationDto
import com.mentora.app.data.model.UserRole
import com.mentora.app.notifications.NotificationHelper
import com.mentora.app.ui.MentoraViewModel
import com.mentora.app.ui.components.EmptyStateCard
import com.mentora.app.ui.components.StatusPill
import com.mentora.app.ui.theme.*
import com.mentora.app.ui.theme.AccentPurple
import com.mentora.app.ui.theme.RoyalBlue
import kotlinx.coroutines.launch

@Composable
fun MessagesTab(vm: MentoraViewModel) {
    val myId = vm.currentProfile?.id.orEmpty()
    val myRole = vm.currentProfile?.role ?: UserRole.STUDENT
    var activeConversation by remember { mutableStateOf<ConversationDto?>(null) }
    var search by remember { mutableStateOf("") }
    var draft by remember { mutableStateOf("") }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val attachmentLauncher = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        val conv = activeConversation ?: return@rememberLauncherForActivityResult
        if (uri != null) {
            scope.launch {
                val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                if (bytes != null) {
                    val mime = context.contentResolver.getType(uri) ?: "application/octet-stream"
                    val name = uri.lastPathSegment?.substringAfterLast('/') ?: "attachment.bin"
                    vm.sendChatMessage(conv.id, draft.ifBlank { "Shared an attachment" }, bytes, name, mime)
                    draft = ""
                }
            }
        }
    }

    val filteredConversations = remember(vm.conversations, search, myRole) {
        val q = search.trim().lowercase()
        if (q.isBlank()) vm.conversations
        else vm.conversations.filter { c ->
            val peer = if (myRole == UserRole.STUDENT) c.teacher else c.student
            (peer?.fullName ?: peer?.email ?: "").lowercase().contains(q) ||
                c.lastMessagePreview.lowercase().contains(q)
        }
    }

    if (activeConversation == null) {
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            item {
                Text("Messages", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                Text("Real-time student & teacher threads", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    placeholder = { Text("Search conversations...") },
                    leadingIcon = { Icon(Icons.Rounded.Search, null) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
            }
            if (filteredConversations.isEmpty()) {
                item {
                    EmptyStateCard("No conversations yet", "Conversations open automatically when you book or confirm a session.", Icons.AutoMirrored.Rounded.Chat)
                }
            } else {
                items(filteredConversations, key = { it.id }) { conv ->
                    val peer = if (myRole == UserRole.STUDENT) conv.teacher else conv.student
                    val unread = vm.unreadCountsByConv[conv.id] ?: 0
                    ElevatedCard(
                        modifier = Modifier.fillMaxWidth().clickable {
                            activeConversation = conv
                            vm.loadMessages(conv.id)
                        },
                        shape = RoundedCornerShape(16.dp)
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = RoyalBlue.copy(alpha = 0.14f),
                                modifier = Modifier.size(44.dp)
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Rounded.Person, null, tint = RoyalBlue)
                                }
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(peer?.fullName?.ifBlank { peer.email } ?: "Participant", fontWeight = FontWeight.SemiBold)
                                Text(
                                    conv.lastMessagePreview.ifBlank { "Tap to start chatting" },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1
                                )
                            }
                            if (unread > 0) {
                                Badge { Text("$unread") }
                            }
                            Icon(Icons.Rounded.ChevronRight, null)
                        }
                    }
                }
            }
        }
    } else {
        val conv = activeConversation!!
        val peer = if (myRole == UserRole.STUDENT) conv.teacher else conv.student
        Column(modifier = Modifier.fillMaxSize()) {
            Surface(tonalElevation = 2.dp, modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = {
                        activeConversation = null
                        vm.clearActiveConversation()
                    }) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Back")
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(peer?.fullName?.ifBlank { peer.email } ?: "Chat", fontWeight = FontWeight.Bold)
                        Text("Firebase Realtime Connected", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    IconButton(onClick = { vm.loadMessages(conv.id) }) {
                        Icon(Icons.Rounded.Refresh, "Refresh")
                    }
                }
            }
            LazyColumn(
                modifier = Modifier.weight(1f).padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (vm.messages.isEmpty()) {
                    item {
                        EmptyStateCard("No messages yet", "Send a greeting or study file below to start this thread.", Icons.AutoMirrored.Rounded.Chat)
                    }
                }
                items(vm.messages, key = { it.id }) { msg ->
                    val isMine = msg.senderId == myId
                    val signedUrl = msg.attachmentPath?.let { vm.signedAttachmentUrls[it] }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = if (isMine) Arrangement.End else Arrangement.Start
                    ) {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = if (isMine) RoyalBlue else MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier.widthIn(max = 280.dp)
                        ) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                if (msg.messageType == "image" && signedUrl != null) {
                                    AsyncImage(
                                        model = signedUrl,
                                        contentDescription = msg.attachmentName ?: "Shared image",
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(140.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                            .clickable {
                                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(signedUrl)))
                                            }
                                    )
                                }
                                if (!msg.attachmentName.isNullOrBlank()) {
                                    Text(
                                        "Attachment: ${msg.attachmentName}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = if (isMine) MaterialTheme.colorScheme.onPrimary else AccentPurple,
                                        modifier = Modifier.clickable {
                                            if (signedUrl != null) {
                                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(signedUrl)))
                                            }
                                        }
                                    )
                                }
                                Text(
                                    msg.content,
                                    color = if (isMine) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface
                                )
                                val ts = msg.createdAt.drop(11).take(5)
                                val receipt = if (isMine) (if (msg.isRead) " ✓✓ Seen" else " ✓ Sent") else ""
                                Text(
                                    "$ts$receipt",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (isMine) MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.78f) else MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                IconButton(onClick = { attachmentLauncher.launch("*/*") }) {
                    Icon(Icons.Rounded.AttachFile, "Attach file")
                }
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    placeholder = { Text("Write a message...") },
                    modifier = Modifier.weight(1f),
                    singleLine = true
                )
                FilledIconButton(
                    onClick = {
                        if (draft.isNotBlank()) {
                            vm.sendChatMessage(conv.id, draft.trim())
                            draft = ""
                        }
                    }
                ) {
                    Icon(Icons.AutoMirrored.Rounded.Send, "Send")
                }
            }
        }
    }
}

@Composable
fun ProfileAndSettingsTab(vm: MentoraViewModel) {
    val profile = vm.currentProfile ?: return
    val context = LocalContext.current
    var showSupportDialog by remember { mutableStateOf(false) }
    var legalDialogTab by remember { mutableStateOf<Int?>(null) }
    var ticketCategory by remember { mutableStateOf("technical") }
    var ticketSubject by remember { mutableStateOf("") }
    var ticketDesc by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        ElevatedCard(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text(profile.fullName.ifBlank { profile.email }, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Text(profile.email, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    StatusPill(profile.role.name.lowercase())
                }
                StatusPill("Account: ${profile.status}")
            }
        }

        // Role-specific Financial Module (Student Payments/Subscriptions vs Teacher Earnings/Payouts)
        if (profile.role == UserRole.STUDENT) {
            ElevatedCard(shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Payments, Receipts & Refunds", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    if (vm.payments.isEmpty()) {
                        Text("No payments recorded yet.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else {
                        vm.payments.take(6).forEach { pay ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("$${"%.2f".format(pay.amount)} ${pay.currency} • ${pay.provider.uppercase()} (${pay.paymentMethod})", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
                                    Text("Receipt: ${pay.receiptNumber ?: "Pending"}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    pay.failureReason?.let {
                                        Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.error)
                                    }
                                }
                                StatusPill(pay.status)
                            }
                            if (pay.status == "failed" || pay.status == "pending") {
                                OutlinedButton(
                                    onClick = { vm.retryPayment(pay.bookingId, "razorpay", "upi") },
                                    modifier = Modifier.fillMaxWidth()
                                ) { Text(if (pay.status == "failed") "Retry Checkout (Razorpay UPI)" else "Complete Payment") }
                            }
                            HorizontalDivider()
                        }
                    }
                    if (vm.refunds.isNotEmpty()) {
                        Text("Refund Status", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelLarge)
                        vm.refunds.forEach { ref ->
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text("$${"%.2f".format(ref.amount)} — ${ref.reason}", style = MaterialTheme.typography.bodySmall)
                                StatusPill(ref.status)
                            }
                        }
                    }
                }
            }

            if (vm.subscriptionPlans.isNotEmpty()) {
                ElevatedCard(shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Membership Plan (${vm.activeSubscriptionSlug.uppercase()})", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            vm.subscriptionPlans.forEach { plan ->
                                FilterChip(
                                    selected = vm.activeSubscriptionSlug == plan.slug,
                                    onClick = { vm.subscribeToPlan(plan.slug) },
                                    label = {
                                        Text(
                                            if (plan.monthlyPriceUsd == 0.0) plan.name
                                            else "${plan.name} ($${plan.monthlyPriceUsd.toInt()})"
                                        )
                                    }
                                )
                            }
                        }
                    }
                }
            }
        } else if (profile.role == UserRole.TEACHER) {
            val completedIds = vm.bookings.filter { it.status == "completed" }.map { it.id }.toSet()
            val paidPays = vm.payments.filter { it.status == "paid" }
            val totalNet = paidPays.sumOf { it.teacherPayout }
            val completedNet = paidPays.filter { it.bookingId in completedIds }.sumOf { it.teacherPayout }
            val pendingNet = maxOf(0.0, totalNet - completedNet)
            val commissionSum = paidPays.sumOf { it.platformFee }
            val refundAdj = vm.refunds.filter { it.status == "processed" }.sumOf { it.amount }
            val payoutSum = vm.payouts.filter { it.status in listOf("pending", "processing", "paid") }.sumOf { it.amount }
            val available = maxOf(0.0, completedNet - refundAdj - payoutSum)

            ElevatedCard(shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Educator Earnings & Payouts", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Available Balance", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("$${"%.2f".format(available)}", fontWeight = FontWeight.ExtraBold, color = RoyalBlue)
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Pending Earnings", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("$${"%.2f".format(pendingNet)}", fontWeight = FontWeight.Bold)
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Total Net Earnings", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("$${"%.2f".format(totalNet)}", fontWeight = FontWeight.Bold, color = SuccessGreen)
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Platform Commission", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("-$${"%.2f".format(commissionSum)}", fontWeight = FontWeight.Bold, color = WarningAmber)
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("Refund Adjustments", color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("-$${"%.2f".format(refundAdj)}", fontWeight = FontWeight.Bold, color = ErrorRed)
                    }
                    if (vm.payouts.isNotEmpty()) {
                        HorizontalDivider()
                        Text("Payout History", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelLarge)
                        vm.payouts.take(5).forEach { po ->
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text("$${"%.2f".format(po.amount)} (${po.periodStart} → ${po.periodEnd})", style = MaterialTheme.typography.bodySmall)
                                StatusPill(po.status)
                            }
                        }
                    }
                }
            }
        }

        // Theme & Native Notifications
        ElevatedCard(shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Appearance & Native Alerts", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = vm.darkModeOverride == false, onClick = { vm.toggleDarkMode(false) }, label = { Text("Light") })
                    FilterChip(selected = vm.darkModeOverride == true, onClick = { vm.toggleDarkMode(true) }, label = { Text("Dark") })
                    FilterChip(selected = vm.darkModeOverride == null, onClick = { vm.toggleDarkMode(null) }, label = { Text("System") })
                }
                OutlinedButton(
                    onClick = {
                        NotificationHelper.showLocalNotification(
                            context,
                            "MENTORA Alert Active",
                            "Push & session reminders are enabled on this Android device."
                        )
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Rounded.NotificationsActive, null)
                    Spacer(Modifier.width(8.dp))
                    Text("Test Native Android Notification")
                }
            }
        }

        // Notifications Inbox
        Text("Recent Notifications (${vm.notifications.count { !it.isRead }} unread)", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        if (vm.notifications.isEmpty()) {
            EmptyStateCard("All caught up", "Session, payment, and message notifications appear here.", Icons.Rounded.NotificationsNone)
        } else {
            vm.notifications.take(6).forEach { n ->
                OutlinedCard(
                    modifier = Modifier.fillMaxWidth().clickable { vm.markNotificationRead(n.id) },
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(n.title, fontWeight = FontWeight.SemiBold)
                            if (!n.isRead) StatusPill("new")
                        }
                        Text(n.body, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }

        // Help Centre, Privacy, Terms & Cancellation Policy
        ElevatedCard(shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Help Centre & Legal Policies", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { legalDialogTab = 0 }, modifier = Modifier.weight(1f)) { Text("Help Centre") }
                    OutlinedButton(onClick = { legalDialogTab = 3 }, modifier = Modifier.weight(1f)) { Text("Cancel Policy") }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(onClick = { legalDialogTab = 1 }, modifier = Modifier.weight(1f)) { Text("Privacy Policy") }
                    OutlinedButton(onClick = { legalDialogTab = 2 }, modifier = Modifier.weight(1f)) { Text("Terms") }
                }
            }
        }

        // Support / Complaint Action
        OutlinedButton(onClick = { showSupportDialog = true }, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Rounded.SupportAgent, null)
            Spacer(Modifier.width(8.dp))
            Text("Submit Support Ticket / Complaint")
        }

        Button(
            onClick = vm::signOut,
            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
            modifier = Modifier.fillMaxWidth().height(48.dp),
            shape = RoundedCornerShape(14.dp)
        ) {
            Icon(Icons.AutoMirrored.Rounded.Logout, null)
            Spacer(Modifier.width(8.dp))
            Text("Sign Out")
        }
    }

    legalDialogTab?.let { tab ->
        LegalAndHelpDialog(initialTab = tab, onDismiss = { legalDialogTab = null })
    }

    if (showSupportDialog) {
        AlertDialog(
            onDismissRequest = { showSupportDialog = false },
            title = { Text("Submit Support Ticket") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(value = ticketCategory, onValueChange = { ticketCategory = it }, label = { Text("Category (payment/technical/conduct/other)") })
                    OutlinedTextField(value = ticketSubject, onValueChange = { ticketSubject = it }, label = { Text("Subject") })
                    OutlinedTextField(value = ticketDesc, onValueChange = { ticketDesc = it }, label = { Text("Description") }, minLines = 3)
                }
            },
            confirmButton = {
                Button(onClick = {
                    vm.createComplaint(ticketCategory, ticketSubject, ticketDesc)
                    showSupportDialog = false
                    ticketSubject = ""
                    ticketDesc = ""
                }) { Text("Submit") }
            },
            dismissButton = { TextButton(onClick = { showSupportDialog = false }) { Text("Cancel") } }
        )
    }
}
