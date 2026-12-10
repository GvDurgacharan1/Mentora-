package com.mentora.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mentora.app.data.model.UserRole
import com.mentora.app.ui.MentoraViewModel
import com.mentora.app.ui.components.EmptyStateCard
import com.mentora.app.ui.components.MiniBarChartCard
import com.mentora.app.ui.components.StatMetricCard
import com.mentora.app.ui.components.StatusPill
import com.mentora.app.ui.theme.*

@Composable
fun AdminOverviewTab(vm: MentoraViewModel) {
    val totalStudents = vm.adminUsers.count { it.role == UserRole.STUDENT }
    val totalTeachers = vm.adminUsers.count { it.role == UserRole.TEACHER }
    val activeUsers = vm.adminUsers.count { it.status == "active" }
    val pendingTeachers = vm.adminTeachers.count { it.verificationStatus in listOf("pending", "under_review") }
    val verifiedTeachers = vm.adminTeachers.count { it.verificationStatus == "approved" }

    val totalBookings = vm.bookings.size
    val completedBookings = vm.bookings.count { it.status == "completed" }
    val cancelledBookings = vm.bookings.count { it.status == "cancelled" }

    val paidPayments = vm.payments.filter { it.status == "paid" }
    val gross = paidPayments.sumOf { it.amount }
    val commission = paidPayments.sumOf { it.platformFee }
    val completedIds = vm.bookings.filter { it.status == "completed" }.map { it.id }.toSet()
    val completedNet = paidPayments.filter { it.bookingId in completedIds }.sumOf { it.teacherPayout }
    val refundAdj = vm.refunds.filter { it.status == "processed" }.sumOf { it.amount }
    val paidPayouts = vm.payouts.filter { it.status == "paid" }.sumOf { it.amount }
    val pendingPayouts = maxOf(0.0, completedNet - refundAdj - paidPayouts)

    LazyColumn(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Text("Admin Control Center", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text("Users, verifications, bookings, revenue, and payouts", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StatMetricCard("Students", totalStudents.toString(), Icons.Rounded.School, RoyalBlue, Modifier.weight(1f))
                StatMetricCard("Teachers", totalTeachers.toString(), Icons.Rounded.Group, AccentPurple, Modifier.weight(1f))
            }
        }
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StatMetricCard("Pending Verify", pendingTeachers.toString(), Icons.Rounded.PendingActions, WarningAmber, Modifier.weight(1f))
                StatMetricCard("Verified Educators", verifiedTeachers.toString(), Icons.Rounded.VerifiedUser, SuccessGreen, Modifier.weight(1f))
            }
        }
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StatMetricCard("Total Bookings", "$totalBookings ($completedBookings done)", Icons.Rounded.CalendarMonth, RoyalBlue, Modifier.weight(1f))
                StatMetricCard("Cancelled / Active", "$cancelledBookings / $activeUsers", Icons.Rounded.Cancel, ErrorRed, Modifier.weight(1f))
            }
        }
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StatMetricCard("Revenue ($${"%.0f".format(commission)} fee)", "$${"%.0f".format(gross)}", Icons.Rounded.Payments, SuccessGreen, Modifier.weight(1f))
                StatMetricCard("Pending Payouts", "$${"%.0f".format(pendingPayouts)}", Icons.Rounded.AccountBalanceWallet, AccentPurple, Modifier.weight(1f))
            }
        }
        item {
            MiniBarChartCard(
                title = "Platform Snapshot",
                subtitle = "Users, pending verifications, completed sessions, and open complaints",
                bars = listOf(
                    "Users" to vm.adminUsers.size.toFloat(),
                    "Verify" to pendingTeachers.toFloat(),
                    "Done" to completedBookings.toFloat(),
                    "Issues" to vm.complaints.count { it.status == "open" }.toFloat()
                ),
                accent = AccentCyan
            )
        }
        item { Text("Recent Activities & Audit Logs", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
        if (vm.auditLogs.isEmpty()) {
            item { EmptyStateCard("No audit events yet", "Sensitive actions automatically generate immutable audit logs.", Icons.Rounded.Policy) }
        } else {
            items(vm.auditLogs.take(15), key = { it.id }) { log ->
                OutlinedCard(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                    Row(modifier = Modifier.padding(12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column {
                            Text(log.action, fontWeight = FontWeight.SemiBold)
                            Text("${log.entityType} • ${log.actorRole ?: "system"}", style = MaterialTheme.typography.bodySmall)
                        }
                        Text(log.createdAt.take(10), style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
        }
    }
}

@Composable
fun AdminUsersTab(vm: MentoraViewModel) {
    var modalTeacherId by remember { mutableStateOf<String?>(null) }
    var decisionType by remember { mutableStateOf("rejected") }
    var reviewReason by remember { mutableStateOf("") }
    var search by remember { mutableStateOf("") }
    var roleFilter by remember { mutableStateOf("all") }

    val filteredUsers = remember(vm.adminUsers, search, roleFilter) {
        val q = search.trim().lowercase()
        vm.adminUsers.filter { u ->
            (roleFilter == "all" || u.role.name.lowercase() == roleFilter) &&
                (q.isBlank() || u.fullName.lowercase().contains(q) || u.email.lowercase().contains(q))
        }
    }

    if (modalTeacherId != null) {
        AlertDialog(
            onDismissRequest = { modalTeacherId = null },
            title = {
                Text(if (decisionType == "documents_requested") "Request Additional Documents" else "Return Teacher Application")
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        if (decisionType == "documents_requested")
                            "Specify required documents (e.g., Degree Certificate, Government Photo ID)."
                        else "Provide a clear rejection reason so the teacher can resubmit.",
                        style = MaterialTheme.typography.bodySmall
                    )
                    OutlinedTextField(
                        value = reviewReason,
                        onValueChange = { reviewReason = it },
                        label = { Text(if (decisionType == "documents_requested") "Document Details" else "Rejection Reason") },
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        val id = modalTeacherId ?: return@Button
                        vm.verifyTeacherAdmin(
                            id,
                            decisionType,
                            reviewReason,
                            if (decisionType == "documents_requested") listOf("Additional Credentials") else emptyList()
                        )
                        modalTeacherId = null
                        reviewReason = ""
                    },
                    enabled = reviewReason.isNotBlank()
                ) { Text("Submit") }
            },
            dismissButton = { TextButton(onClick = { modalTeacherId = null }) { Text("Cancel") } }
        )
    }

    LazyColumn(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { Text("Teacher Verification Queue", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold) }
        if (vm.adminTeachers.isEmpty()) {
            item { EmptyStateCard("No teachers registered", "New teacher signups appear here for credential review.", Icons.Rounded.School) }
        } else {
            items(vm.adminTeachers, key = { it.id }) { t ->
                ElevatedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text(t.profiles?.fullName?.ifBlank { t.profiles.email } ?: t.id, fontWeight = FontWeight.Bold)
                            StatusPill(t.verificationStatus)
                        }
                        Text(t.headline.ifBlank { "Educator" }, style = MaterialTheme.typography.bodySmall)
                        if (t.primaryQualification.isNotBlank()) {
                            Text("Qualification: ${t.primaryQualification} • Mode: ${t.teachingMode}", style = MaterialTheme.typography.labelSmall)
                        }
                        if (!t.rejectionReason.isNullOrBlank()) {
                            Text("Feedback: ${t.rejectionReason}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                        }
                        if (t.verificationStatus != "approved") {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Button(onClick = { vm.verifyTeacherAdmin(t.id, "approved") }, modifier = Modifier.weight(1f)) { Text("Approve") }
                                OutlinedButton(
                                    onClick = { modalTeacherId = t.id; decisionType = "documents_requested"; reviewReason = "" },
                                    modifier = Modifier.weight(1f)
                                ) { Text("Req Docs") }
                                OutlinedButton(
                                    onClick = { modalTeacherId = t.id; decisionType = "rejected"; reviewReason = "" },
                                    modifier = Modifier.weight(1f)
                                ) { Text("Reject") }
                            }
                        }
                    }
                }
            }
        }

        item { Text("User Governance (${filteredUsers.size})", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    label = { Text("Search users by name or email...") },
                    modifier = Modifier.fillMaxWidth()
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(listOf("all", "student", "teacher", "admin")) { r ->
                        FilterChip(
                            selected = roleFilter == r,
                            onClick = { roleFilter = r },
                            label = { Text(r.replaceFirstChar { it.uppercase() }) }
                        )
                    }
                }
            }
        }
        items(filteredUsers.take(30), key = { it.id }) { u ->
            OutlinedCard(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.padding(12.dp).fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(u.fullName.ifBlank { u.email }, fontWeight = FontWeight.SemiBold)
                        Text(u.email, style = MaterialTheme.typography.bodySmall)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            StatusPill(u.role.name.lowercase())
                            StatusPill(u.status)
                        }
                    }
                    if (u.id != vm.currentProfile?.id && u.role != UserRole.ADMIN) {
                        OutlinedButton(onClick = {
                            vm.updateUserStatusAdmin(u.id, if (u.status == "suspended") "active" else "suspended")
                        }) {
                            Text(if (u.status == "suspended") "Activate" else "Suspend")
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun AdminOperationsTab(vm: MentoraViewModel) {
    var subjName by remember { mutableStateOf("") }
    var subjCategory by remember { mutableStateOf("Mathematics") }
    var subjDesc by remember { mutableStateOf("") }
    var annTitle by remember { mutableStateOf("") }
    var annBody by remember { mutableStateOf("") }

    LazyColumn(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { Text("Subjects, Announcements & Disputes", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold) }
        item {
            ElevatedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Broadcast Platform Announcement", fontWeight = FontWeight.Bold)
                    OutlinedTextField(value = annTitle, onValueChange = { annTitle = it }, label = { Text("Announcement Title") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = annBody, onValueChange = { annBody = it }, label = { Text("Message") }, modifier = Modifier.fillMaxWidth())
                    Button(
                        onClick = {
                            vm.publishAnnouncementAdmin(annTitle.trim(), annBody.trim(), "all")
                            annTitle = ""; annBody = ""
                        },
                        enabled = annTitle.isNotBlank() && annBody.isNotBlank(),
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Send Announcement") }
                }
            }
        }

        item {
            ElevatedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Create Academic Subject", fontWeight = FontWeight.Bold)
                    OutlinedTextField(value = subjName, onValueChange = { subjName = it }, label = { Text("Subject Name") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = subjCategory, onValueChange = { subjCategory = it }, label = { Text("Category") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = subjDesc, onValueChange = { subjDesc = it }, label = { Text("Description") }, modifier = Modifier.fillMaxWidth())
                    Button(
                        onClick = {
                            vm.createSubjectAdmin(subjName, subjCategory, subjDesc)
                            subjName = ""; subjDesc = ""
                        },
                        enabled = subjName.isNotBlank(),
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Add Subject") }
                }
            }
        }

        item { Text("Subjects Catalog (${vm.subjects.size})", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
        items(vm.subjects, key = { it.id }) { s ->
            OutlinedCard(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.padding(12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(s.name, fontWeight = FontWeight.Bold)
                        Text(s.category, style = MaterialTheme.typography.bodySmall)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        StatusPill(if (s.isActive) "active" else "suspended")
                        OutlinedButton(onClick = { vm.toggleSubjectArchiveAdmin(s.id, !s.isActive) }) {
                            Text(if (s.isActive) "Archive" else "Restore")
                        }
                    }
                }
            }
        }

        item { Text("Refund Requests (${vm.refunds.size})", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
        if (vm.refunds.isEmpty()) {
            item { EmptyStateCard("No refund requests", "Refund requests submitted from cancellations appear here.", Icons.Rounded.Payments) }
        } else {
            items(vm.refunds, key = { it.id }) { ref ->
                ElevatedCard(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("$${"%.2f".format(ref.amount)} — ${ref.reason}", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            StatusPill(ref.status)
                        }
                        if (ref.status == "pending") {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { vm.processRefundAdmin(ref.id, true) }, modifier = Modifier.weight(1f)) {
                                    Text("Approve Refund")
                                }
                                OutlinedButton(onClick = { vm.processRefundAdmin(ref.id, false) }, modifier = Modifier.weight(1f)) {
                                    Text("Reject")
                                }
                            }
                        }
                    }
                }
            }
        }

        item { Text("Disburse Teacher Payout", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
        item {
            var payoutAmountText by remember { mutableStateOf("") }
            val firstTeacher = vm.adminTeachers.firstOrNull()
            var targetTeacherId by remember(vm.adminTeachers) { mutableStateOf(firstTeacher?.id.orEmpty()) }
            ElevatedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Select Approved Educator", fontWeight = FontWeight.Bold)
                    vm.adminTeachers.take(4).forEach { t ->
                        FilterChip(
                            selected = targetTeacherId == t.id,
                            onClick = { targetTeacherId = t.id },
                            label = { Text(t.profiles?.fullName?.ifBlank { t.profiles.email } ?: t.id.take(8)) }
                        )
                    }
                    OutlinedTextField(
                        value = payoutAmountText,
                        onValueChange = { payoutAmountText = it },
                        label = { Text("Payout Amount (USD)") },
                        modifier = Modifier.fillMaxWidth()
                    )
                    Button(
                        onClick = {
                            val amt = payoutAmountText.toDoubleOrNull() ?: 0.0
                            if (amt > 0.0 && targetTeacherId.isNotBlank()) {
                                vm.createTeacherPayoutAdmin(targetTeacherId, amt, "2026-12-01", "2026-12-31", null)
                                payoutAmountText = ""
                            }
                        },
                        enabled = (payoutAmountText.toDoubleOrNull() ?: 0.0) > 0.0 && targetTeacherId.isNotBlank(),
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Disburse Payout") }
                }
            }
        }

        item { Text("Complaints (${vm.complaints.size})", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
        items(vm.complaints, key = { it.id }) { c ->
            ElevatedCard(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(c.subject, fontWeight = FontWeight.Bold)
                        StatusPill(c.status)
                    }
                    Text(c.description, style = MaterialTheme.typography.bodySmall)
                    if (c.status != "resolved") {
                        Button(onClick = { vm.resolveComplaintAdmin(c.id, "Reviewed and resolved by admin") }) {
                            Text("Mark Resolved")
                        }
                    }
                }
            }
        }

        item { Text("Review Moderation (${vm.reviews.size})", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
        items(vm.reviews.take(15), key = { it.id }) { r ->
            OutlinedCard(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.padding(12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("${r.rating}★ — ${r.student?.fullName ?: "Student"}", fontWeight = FontWeight.Bold)
                        Text(r.comment, style = MaterialTheme.typography.bodySmall)
                    }
                    OutlinedButton(onClick = { vm.moderateReviewAdmin(r.id, !r.isHidden) }) {
                        Text(if (r.isHidden) "Restore" else "Hide")
                    }
                }
            }
        }
    }
}
