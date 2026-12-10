package com.mentora.app.ui.screens

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.EventNote
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mentora.app.ui.MentoraViewModel
import com.mentora.app.ui.components.EmptyStateCard
import com.mentora.app.ui.components.MiniBarChartCard
import com.mentora.app.ui.components.StatMetricCard
import com.mentora.app.ui.components.StatusPill
import com.mentora.app.ui.theme.*
import java.io.ByteArrayOutputStream
import java.util.Calendar

@Composable
fun TeacherDashboardTab(vm: MentoraViewModel) {
    val pending = vm.bookings.filter { it.status in listOf("pending", "rescheduled") }
    val earned = vm.payments.filter { it.status == "paid" }.sumOf { it.teacherPayout }
    val completed = vm.bookings.count { it.status == "completed" }
    val teacherProfile = vm.myTeacherProfile
    val verificationStatus = teacherProfile?.verificationStatus ?: "pending"

    var resubHeadline by remember(teacherProfile?.id, teacherProfile?.headline) {
        mutableStateOf(teacherProfile?.headline ?: "")
    }
    var resubQualification by remember(teacherProfile?.id, teacherProfile?.primaryQualification) {
        mutableStateOf(teacherProfile?.primaryQualification ?: "")
    }
    var resubBio by remember(teacherProfile?.id, teacherProfile?.bio) {
        mutableStateOf(teacherProfile?.bio ?: "")
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text("Educator Workspace", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatusPill("Account: ${vm.currentProfile?.status ?: "pending"}")
                StatusPill("Verification: $verificationStatus")
            }
        }
        if (verificationStatus == "rejected") {
            item {
                ElevatedCard(
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.elevatedCardColors(containerColor = MaterialTheme.colorScheme.errorContainer),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            "Verification Returned for Changes",
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onErrorContainer
                        )
                        Text(
                            teacherProfile?.rejectionReason ?: "Please review your qualifications and bio before resubmitting.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onErrorContainer
                        )
                        OutlinedTextField(
                            value = resubHeadline,
                            onValueChange = { resubHeadline = it },
                            label = { Text("Headline") },
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = resubQualification,
                            onValueChange = { resubQualification = it },
                            label = { Text("Primary Qualification") },
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = resubBio,
                            onValueChange = { resubBio = it },
                            label = { Text("Updated Biography") },
                            modifier = Modifier.fillMaxWidth()
                        )
                        Button(
                            onClick = { vm.resubmitTeacherVerification(resubHeadline, resubBio, resubQualification) },
                            enabled = !vm.isActionLoading && resubBio.trim().length >= 20,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Resubmit for Verification")
                        }
                    }
                }
            }
        } else if (verificationStatus != "approved") {
            item {
                OutlinedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Verification Pending Admin Review ($verificationStatus)", fontWeight = FontWeight.Bold, color = WarningAmber)
                        Text("1. Profile & Academic Documents Submitted ✓", style = MaterialTheme.typography.bodySmall, color = SuccessGreen)
                        Text("2. Administrator Credential Review (In Progress)", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                        Text(
                            "3. Public Discovery & Paid Bookings (Unlocked upon approval)",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StatMetricCard("Pending Requests", pending.size.toString(), Icons.Rounded.PendingActions, WarningAmber, Modifier.weight(1f))
                StatMetricCard("Net Earnings", "$${"%.0f".format(earned)}", Icons.Rounded.AccountBalanceWallet, SuccessGreen, Modifier.weight(1f))
            }
        }
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StatMetricCard("Completed", completed.toString(), Icons.Rounded.CheckCircle, RoyalBlue, Modifier.weight(1f))
                StatMetricCard("Reviews", vm.reviews.size.toString(), Icons.Rounded.Star, AccentPurple, Modifier.weight(1f))
            }
        }
        item {
            MiniBarChartCard(
                title = "Teaching Activity",
                subtitle = "Requests, confirmed classes, and completed sessions",
                bars = listOf(
                    "Pending" to pending.size.toFloat(),
                    "Active" to vm.classes.count { it.status == "scheduled" || it.status == "live" }.toFloat(),
                    "Done" to completed.toFloat(),
                    "Reviews" to vm.reviews.size.toFloat()
                ),
                accent = AccentPurple
            )
        }
        item {
            Text("Incoming Booking Requests", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        }
        if (pending.isEmpty()) {
            item {
                EmptyStateCard("No pending requests", "Students booking your open availability slots appear here.", Icons.AutoMirrored.Rounded.EventNote)
            }
        } else {
            items(pending, key = { it.id }) { b ->
                ElevatedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("${b.bookingRef.ifBlank { b.id.take(8) }} • ${b.student?.fullName ?: "Student"} • ${b.subjects?.name ?: "Session"}", fontWeight = FontWeight.Bold)
                        StatusPill(b.status)
                        Text("${b.startAt.take(16).replace('T', ' ')} UTC • ${b.durationMinutes} min • Net $${"%.2f".format(b.teacherNetAmount)}", style = MaterialTheme.typography.bodySmall)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(onClick = { vm.respondBooking(b.id, "confirm") }, modifier = Modifier.weight(1f)) {
                                Text("Accept")
                            }
                            OutlinedButton(onClick = { vm.respondBooking(b.id, "reject", "Slot unavailable") }, modifier = Modifier.weight(1f)) {
                                Text("Reject")
                            }
                        }
                    }
                }
            }
        }
        val confirmed = vm.bookings.filter { it.status == "confirmed" }
        if (confirmed.isNotEmpty()) {
            item { Text("Confirmed Appointments", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
            items(confirmed.take(5), key = { "conf-${it.id}" }) { b ->
                OutlinedCard(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                    Row(modifier = Modifier.padding(12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("${b.bookingRef.ifBlank { "CONF" }} • ${b.student?.fullName ?: "Student"}", fontWeight = FontWeight.SemiBold)
                            Text("${b.startAt.take(16).replace('T', ' ')} UTC", style = MaterialTheme.typography.bodySmall)
                        }
                        TextButton(onClick = { vm.markNoShow(b.id) }) { Text("No-show", color = ErrorRed) }
                    }
                }
            }
        }
    }
}

@Composable
fun TeacherOperationsTab(vm: MentoraViewModel) {
    var subTab by remember { mutableIntStateOf(0) }
    val context = LocalContext.current

    // Availability state
    var dayOfWeek by remember { mutableIntStateOf(1) }
    var blockMode by remember { mutableStateOf(false) }
    var blockDate by remember { mutableStateOf("%04d-%02d-%02d".format(Calendar.getInstance().get(Calendar.YEAR), Calendar.getInstance().get(Calendar.MONTH) + 1, Calendar.getInstance().get(Calendar.DAY_OF_MONTH))) }
    var startTime by remember { mutableStateOf("09:00") }
    var endTime by remember { mutableStateOf("17:00") }

    // Qualification state
    var qualTitle by remember { mutableStateOf("") }
    var qualInstitution by remember { mutableStateOf("") }
    var qualField by remember { mutableStateOf("") }
    var qualDocBytes by remember { mutableStateOf<ByteArray?>(null) }
    var qualDocName by remember { mutableStateOf<String?>(null) }

    val docPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            qualDocBytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            qualDocName = uri.lastPathSegment?.substringAfterLast('/') ?: "credential.pdf"
        }
    }

    val cameraLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicturePreview()) { bmp: Bitmap? ->
        if (bmp != null) {
            val out = ByteArrayOutputStream()
            bmp.compress(Bitmap.CompressFormat.JPEG, 88, out)
            qualDocBytes = out.toByteArray()
            qualDocName = "credential_photo_${System.currentTimeMillis()}.jpg"
        }
    }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Teaching Setup", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
            SegmentedButton(selected = subTab == 0, onClick = { subTab = 0 }, shape = SegmentedButtonDefaults.itemShape(0, 3)) { Text("Availability") }
            SegmentedButton(selected = subTab == 1, onClick = { subTab = 1 }, shape = SegmentedButtonDefaults.itemShape(1, 3)) { Text("Subjects") }
            SegmentedButton(selected = subTab == 2, onClick = { subTab = 2 }, shape = SegmentedButtonDefaults.itemShape(2, 3)) { Text("Verify") }
        }

        when (subTab) {
            0 -> {
                ElevatedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Manage Availability & Blocked Dates", fontWeight = FontWeight.Bold)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(selected = !blockMode, onClick = { blockMode = false }, label = { Text("Weekly Open") })
                            FilterChip(selected = blockMode, onClick = { blockMode = true }, label = { Text("Block Date") })
                        }
                        if (blockMode) {
                            OutlinedButton(onClick = {
                                val cal = Calendar.getInstance()
                                DatePickerDialog(context, { _, y, m, d ->
                                    blockDate = "%04d-%02d-%02d".format(y, m + 1, d)
                                }, cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH)).show()
                            }, modifier = Modifier.fillMaxWidth()) { Text("Blocked Date: $blockDate") }
                        } else {
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                val days = listOf("Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat")
                                items(days.indices.toList()) { d ->
                                    FilterChip(selected = dayOfWeek == d, onClick = { dayOfWeek = d }, label = { Text(days[d]) })
                                }
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = {
                                TimePickerDialog(context, { _, h, m -> startTime = "%02d:%02d".format(h, m) }, 9, 0, true).show()
                            }, modifier = Modifier.weight(1f)) { Text("Start: $startTime") }
                            OutlinedButton(onClick = {
                                TimePickerDialog(context, { _, h, m -> endTime = "%02d:%02d".format(h, m) }, 17, 0, true).show()
                            }, modifier = Modifier.weight(1f)) { Text("End: $endTime") }
                        }
                        Button(onClick = {
                            vm.addAvailability(
                                dayOfWeek = if (blockMode) null else dayOfWeek,
                                startTime = "$startTime:00",
                                endTime = "$endTime:00",
                                duration = 60,
                                specificDate = if (blockMode) blockDate else null,
                                isBlocked = blockMode
                            )
                        }, modifier = Modifier.fillMaxWidth()) {
                            Text(if (blockMode) "Block Time Window" else "Save Slot")
                        }
                    }
                }
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(vm.teacherAvailability, key = { it.id }) { slot ->
                        OutlinedCard(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                            Row(modifier = Modifier.padding(12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(
                                    "${slot.specificDate ?: "Day ${slot.dayOfWeek ?: "-"}"}: ${slot.startTime.take(5)} – ${slot.endTime.take(5)} (${slot.slotDurationMinutes}m)"
                                )
                                StatusPill(if (slot.isBlocked) "rejected" else "active")
                            }
                        }
                    }
                }
            }
            1 -> {
                var rateText by remember { mutableStateOf("45") }
                var pickedSubjectId by remember(vm.subjects) { mutableStateOf(vm.subjects.firstOrNull()?.id.orEmpty()) }
                ElevatedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Add Teaching Subject & Rate", fontWeight = FontWeight.Bold)
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            items(vm.subjects, key = { it.id }) { s ->
                                FilterChip(selected = pickedSubjectId == s.id, onClick = { pickedSubjectId = s.id }, label = { Text(s.name) })
                            }
                        }
                        OutlinedTextField(value = rateText, onValueChange = { rateText = it }, label = { Text("Hourly Rate (USD)") }, modifier = Modifier.fillMaxWidth())
                        Button(
                            onClick = { vm.addTeacherSubject(pickedSubjectId, rateText.toDoubleOrNull() ?: 40.0, "all_levels") },
                            enabled = pickedSubjectId.isNotBlank(),
                            modifier = Modifier.fillMaxWidth()
                        ) { Text("Save Subject Rate") }
                    }
                }
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(vm.teacherSubjects, key = { it.id }) { ts ->
                        OutlinedCard(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                            Row(modifier = Modifier.padding(12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(ts.subjects?.name ?: "Subject", fontWeight = FontWeight.SemiBold)
                                Text("$${"%.2f".format(ts.hourlyRate)}/hr", color = RoyalBlue, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
            2 -> {
                ElevatedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Submit Qualification Document", fontWeight = FontWeight.Bold)
                        OutlinedTextField(value = qualTitle, onValueChange = { qualTitle = it }, label = { Text("Degree / Certification Title") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = qualInstitution, onValueChange = { qualInstitution = it }, label = { Text("University / Institution") }, modifier = Modifier.fillMaxWidth())
                        OutlinedTextField(value = qualField, onValueChange = { qualField = it }, label = { Text("Field of Study") }, modifier = Modifier.fillMaxWidth())
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = { docPicker.launch("*/*") }, modifier = Modifier.weight(1f)) {
                                Icon(Icons.Rounded.UploadFile, null)
                                Spacer(Modifier.width(4.dp))
                                Text("Pick File")
                            }
                            OutlinedButton(onClick = { cameraLauncher.launch(null) }, modifier = Modifier.weight(1f)) {
                                Icon(Icons.Rounded.CameraAlt, null)
                                Spacer(Modifier.width(4.dp))
                                Text("Camera")
                            }
                        }
                        qualDocName?.let { Text("Attached: $it", style = MaterialTheme.typography.labelSmall, color = SuccessGreen) }
                        Button(
                            onClick = {
                                vm.uploadQualification(qualTitle, qualInstitution, qualField, 2024, qualDocBytes, qualDocName)
                                qualTitle = ""; qualInstitution = ""; qualField = ""; qualDocBytes = null; qualDocName = null
                            },
                            enabled = qualTitle.isNotBlank() && qualInstitution.isNotBlank(),
                            modifier = Modifier.fillMaxWidth()
                        ) { Text("Submit for Admin Verification") }
                    }
                }
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(vm.qualifications, key = { it.id }) { q ->
                        OutlinedCard(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                            Row(modifier = Modifier.padding(12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column {
                                    Text(q.title, fontWeight = FontWeight.Bold)
                                    Text(q.institution, style = MaterialTheme.typography.bodySmall)
                                }
                                StatusPill(q.verificationStatus)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun TeacherClassesTab(vm: MentoraViewModel) {
    val context = LocalContext.current
    var materialTitle by remember { mutableStateOf("") }
    var assignTitle by remember { mutableStateOf("") }
    var assignDue by remember { mutableStateOf("2026-12-20") }
    var pickedSubjectId by remember(vm.subjects) { mutableStateOf(vm.subjects.firstOrNull()?.id.orEmpty()) }

    val materialPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null && pickedSubjectId.isNotBlank()) {
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: return@rememberLauncherForActivityResult
            val mime = context.contentResolver.getType(uri) ?: "application/pdf"
            val name = uri.lastPathSegment?.substringAfterLast('/') ?: "material.pdf"
            vm.uploadMaterial(pickedSubjectId, materialTitle.ifBlank { name }, "Uploaded from Android", bytes, name, mime)
            materialTitle = ""
        }
    }

    var endingClassId by remember { mutableStateOf<String?>(null) }
    var attendanceStatus by remember { mutableStateOf("present") }
    var sessionSummaryInput by remember { mutableStateOf("") }

    endingClassId?.let { cid ->
        AlertDialog(
            onDismissRequest = { endingClassId = null },
            title = { Text("End Class & Attendance") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("present", "late", "absent").forEach { st ->
                            FilterChip(selected = attendanceStatus == st, onClick = { attendanceStatus = st }, label = { Text(st) })
                        }
                    }
                    OutlinedTextField(
                        value = sessionSummaryInput,
                        onValueChange = { sessionSummaryInput = it },
                        label = { Text("Session Notes / Student Feedback") },
                        minLines = 2
                    )
                }
            },
            confirmButton = {
                Button(onClick = {
                    vm.completeClass(cid, sessionSummaryInput.ifBlank { "Completed via Android" }, attendanceStatus)
                    endingClassId = null
                    sessionSummaryInput = ""
                }) { Text("Save & End Class") }
            },
            dismissButton = { TextButton(onClick = { endingClassId = null }) { Text("Cancel") } }
        )
    }

    LazyColumn(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { Text("Classes, Materials & Assignments", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold) }
        if (vm.classes.isEmpty()) {
            item { EmptyStateCard("No scheduled classes", "Accept student booking requests to conduct live classes.", Icons.Rounded.VideoCameraFront) }
        } else {
            items(vm.classes, key = { it.id }) { cls ->
                ElevatedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(cls.title, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            StatusPill(cls.status)
                        }
                        if (cls.sessionSummary.isNotBlank()) {
                            Text("Notes: ${cls.sessionSummary}", style = MaterialTheme.typography.bodySmall, color = RoyalBlue)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (cls.status != "ended") {
                                Button(
                                    onClick = {
                                        vm.startLiveClass(cls.id) { url ->
                                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                                        }
                                    },
                                    modifier = Modifier.weight(1f)
                                ) { Text(if (cls.status == "live") "Rejoin Jitsi" else "Start Class") }
                                OutlinedButton(
                                    onClick = {
                                        endingClassId = cls.id
                                        sessionSummaryInput = cls.sessionSummary
                                    },
                                    modifier = Modifier.weight(1f)
                                ) { Text("End & Grade") }
                            }
                        }
                    }
                }
            }
        }
        item {
            ElevatedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Upload Material & Publish Assignment", fontWeight = FontWeight.Bold)
                    OutlinedTextField(value = materialTitle, onValueChange = { materialTitle = it }, label = { Text("Material Title") }, modifier = Modifier.fillMaxWidth())
                    OutlinedButton(onClick = { materialPicker.launch("*/*") }, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Rounded.CloudUpload, null)
                        Spacer(Modifier.width(6.dp))
                        Text("Pick File & Upload Material")
                    }
                    HorizontalDivider()
                    OutlinedTextField(value = assignTitle, onValueChange = { assignTitle = it }, label = { Text("Assignment Title") }, modifier = Modifier.fillMaxWidth())
                    OutlinedButton(onClick = {
                        val cal = Calendar.getInstance()
                        DatePickerDialog(context, { _, y, m, d -> assignDue = "%04d-%02d-%02d".format(y, m + 1, d) }, cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH)).show()
                    }, modifier = Modifier.fillMaxWidth()) {
                        Text("Due Date: $assignDue")
                    }
                    Button(
                        onClick = {
                            vm.createAssignment(pickedSubjectId, assignTitle, "Complete and upload solution", "${assignDue}T23:59:00Z", 100)
                            assignTitle = ""
                        },
                        enabled = assignTitle.isNotBlank() && pickedSubjectId.isNotBlank(),
                        modifier = Modifier.fillMaxWidth()
                    ) { Text("Publish Assignment") }
                }
            }
        }
    }
}
