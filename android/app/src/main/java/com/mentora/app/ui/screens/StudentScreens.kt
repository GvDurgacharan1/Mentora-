package com.mentora.app.ui.screens

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mentora.app.data.model.AvailabilitySlotDto
import com.mentora.app.data.model.BookingDto
import com.mentora.app.data.model.BusySlotDto
import com.mentora.app.data.model.TeacherProfileDto
import com.mentora.app.ui.MentoraViewModel
import com.mentora.app.ui.components.EmptyStateCard
import com.mentora.app.ui.components.MiniBarChartCard
import com.mentora.app.ui.components.StatMetricCard
import com.mentora.app.ui.components.StatusPill
import com.mentora.app.ui.theme.*
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Calendar

@Composable
fun StudentDashboardTab(
    vm: MentoraViewModel,
    onGoExplore: () -> Unit,
    onGoSchedule: () -> Unit,
    onGoAi: () -> Unit = {}
) {
    val upcoming = vm.bookings.filter { it.status in listOf("pending", "confirmed", "rescheduled") }
    val completed = vm.bookings.count { it.status == "completed" }
    val totalSpent = vm.payments.filter { it.status == "paid" }.sumOf { it.amount }
    val unread = vm.notifications.count { !it.isRead }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Text(
                "Welcome back, ${vm.currentProfile?.fullName?.ifBlank { "Student" }}",
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold
            )
            Text(
                "Learn Better. Connect Smarter. Grow Together.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StatMetricCard("Upcoming", upcoming.size.toString(), Icons.Rounded.Event, RoyalBlue, Modifier.weight(1f))
                StatMetricCard("Completed", completed.toString(), Icons.Rounded.CheckCircle, SuccessGreen, Modifier.weight(1f))
            }
        }
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StatMetricCard("Spent", "$${"%.0f".format(totalSpent)}", Icons.Rounded.Payments, AccentPurple, Modifier.weight(1f))
                StatMetricCard("Unread Alerts", unread.toString(), Icons.Rounded.Notifications, AccentCyan, Modifier.weight(1f))
            }
        }
        item {
            MiniBarChartCard(
                title = "Session Progress Summary",
                subtitle = "Distribution across your bookings",
                bars = listOf(
                    "Pending" to vm.bookings.count { it.status == "pending" }.toFloat(),
                    "Active" to vm.bookings.count { it.status == "confirmed" }.toFloat(),
                    "Done" to completed.toFloat(),
                    "Alerts" to unread.toFloat()
                ),
                accent = RoyalBlue
            )
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(onClick = onGoExplore, modifier = Modifier.weight(1f).height(48.dp), shape = RoundedCornerShape(14.dp)) {
                    Icon(Icons.Rounded.Search, null)
                    Spacer(Modifier.width(6.dp))
                    Text("Find Teachers")
                }
                OutlinedButton(onClick = onGoSchedule, modifier = Modifier.weight(1f).height(48.dp), shape = RoundedCornerShape(14.dp)) {
                    Icon(Icons.Rounded.CalendarToday, null)
                    Spacer(Modifier.width(6.dp))
                    Text("My Schedule")
                }
            }
        }
        item {
            ElevatedCard(
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth().clickable { onGoAi() }
            ) {
                Row(
                    modifier = Modifier.padding(14.dp).fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("MENTORA AI Study Companion", fontWeight = FontWeight.Bold, color = AccentPurple)
                        Text("Optional smart teacher matchmaker, study plans, and post-class revision.", style = MaterialTheme.typography.bodySmall)
                    }
                    Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = AccentPurple)
                }
            }
        }
        item {
            Text("Upcoming Sessions", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        }
        if (upcoming.isEmpty()) {
            item {
                EmptyStateCard("No upcoming sessions", "Explore verified educators and book your next class.", Icons.Rounded.EventAvailable)
            }
        } else {
            items(upcoming.take(4), key = { it.id }) { b ->
                BookingItemCard(b, onCancel = { reason -> vm.cancelBooking(b.id, reason) })
            }
        }
    }
}

@Composable
fun StudentExploreTab(vm: MentoraViewModel) {
    var search by remember { mutableStateOf("") }
    var minRateInput by remember { mutableStateOf("") }
    var maxRateInput by remember { mutableStateOf("") }
    var qualFilter by remember { mutableStateOf("") }
    var modeFilter by remember { mutableStateOf("all") }
    var minRating by remember { mutableStateOf<Double?>(null) }
    var sortBy by remember { mutableStateOf("rating") }
    var modalTeacher by remember { mutableStateOf<TeacherProfileDto?>(null) }
    var modalStartInBook by remember { mutableStateOf(false) }

    fun applyAllFilters() {
        vm.filterTeachers(
            query = search,
            maxRate = maxRateInput.toDoubleOrNull(),
            minRating = minRating,
            minRate = minRateInput.toDoubleOrNull(),
            qualification = qualFilter,
            teachingMode = modeFilter,
            sortBy = sortBy
        )
    }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Find Verified Teachers", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Name, subject, degree...") },
                leadingIcon = { Icon(Icons.Rounded.Search, null) },
                singleLine = true,
                modifier = Modifier.weight(1.4f)
            )
            OutlinedTextField(
                value = minRateInput,
                onValueChange = { minRateInput = it },
                placeholder = { Text("Min $") },
                singleLine = true,
                modifier = Modifier.weight(0.65f)
            )
            OutlinedTextField(
                value = maxRateInput,
                onValueChange = { maxRateInput = it },
                placeholder = { Text("Max $") },
                singleLine = true,
                modifier = Modifier.weight(0.65f)
            )
        }

        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            item {
                FilterChip(
                    selected = qualFilter == "ph.d",
                    onClick = { qualFilter = if (qualFilter == "ph.d") "" else "ph.d"; applyAllFilters() },
                    label = { Text("Ph.D.") }
                )
            }
            item {
                FilterChip(
                    selected = qualFilter == "master",
                    onClick = { qualFilter = if (qualFilter == "master") "" else "master"; applyAllFilters() },
                    label = { Text("Master's") }
                )
            }
            item {
                FilterChip(
                    selected = modeFilter == "online",
                    onClick = { modeFilter = if (modeFilter == "online") "all" else "online"; applyAllFilters() },
                    label = { Text("Online") }
                )
            }
            item {
                FilterChip(
                    selected = modeFilter == "in_person",
                    onClick = { modeFilter = if (modeFilter == "in_person") "all" else "in_person"; applyAllFilters() },
                    label = { Text("In-person") }
                )
            }
            item {
                FilterChip(
                    selected = (minRating ?: 0.0) >= 4.5,
                    onClick = { minRating = if ((minRating ?: 0.0) >= 4.5) null else 4.5; applyAllFilters() },
                    label = { Text("4.5+ ★") }
                )
            }
            item {
                FilterChip(
                    selected = sortBy == "price_asc",
                    onClick = { sortBy = if (sortBy == "price_asc") "rating" else "price_asc"; applyAllFilters() },
                    label = { Text("Lowest Price") }
                )
            }
            item {
                FilterChip(
                    selected = sortBy == "experience",
                    onClick = { sortBy = if (sortBy == "experience") "rating" else "experience"; applyAllFilters() },
                    label = { Text("Experience") }
                )
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = { applyAllFilters() }, shape = RoundedCornerShape(12.dp)) { Text("Apply Filters") }
            TextButton(onClick = {
                search = ""; minRateInput = ""; maxRateInput = ""
                qualFilter = ""; modeFilter = "all"; minRating = null; sortBy = "rating"
                applyAllFilters()
            }) { Text("Reset") }
        }

        if (vm.subjects.isNotEmpty()) {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(vm.subjects, key = { it.id }) { subj ->
                    AssistChip(onClick = { search = subj.name; applyAllFilters() }, label = { Text(subj.name) })
                }
            }
        }

        if (vm.teachers.isEmpty()) {
            EmptyStateCard("No teachers found", "Try clearing qualification, price, or search filters.", Icons.Rounded.PersonSearch)
            Button(
                onClick = {
                    search = ""; minRateInput = ""; maxRateInput = ""
                    qualFilter = ""; modeFilter = "all"; minRating = null; sortBy = "rating"
                    applyAllFilters()
                },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp)
            ) { Text("Reset All Filters") }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(vm.teachers, key = { it.id }) { teacher ->
                    val isFav = vm.favoriteTeacherIds.contains(teacher.id)
                    val initial = (teacher.profiles?.fullName?.firstOrNull() ?: 'T').uppercaseChar().toString()
                    ElevatedCard(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp)) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                                    Box(
                                        modifier = Modifier
                                            .size(44.dp)
                                            .clip(CircleShape)
                                            .background(Brush.linearGradient(listOf(DeepNavyBlue, RoyalBlue, AccentPurple))),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(initial, color = Color.White, fontWeight = FontWeight.Bold)
                                    }
                                    Column {
                                        Text(teacher.profiles?.fullName?.ifBlank { "Verified Educator" } ?: "Verified Educator", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                        Text(teacher.primaryQualification.ifBlank { teacher.headline.ifBlank { "Verified Specialist" } }, style = MaterialTheme.typography.labelMedium, color = RoyalBlue)
                                    }
                                }
                                IconButton(onClick = { vm.toggleFavorite(teacher.id) }) {
                                    Icon(
                                        imageVector = if (isFav) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                                        contentDescription = "Favorite",
                                        tint = if (isFav) ErrorRed else MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                            Text(teacher.bio.ifBlank { teacher.headline }, maxLines = 2, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text("★ ${"%.1f".format(teacher.ratingAvg)} (${teacher.reviewCount})", style = MaterialTheme.typography.labelMedium, color = WarningAmber)
                                Text("${teacher.yearsExperience} yrs • ${teacher.teachingMode}", style = MaterialTheme.typography.labelMedium)
                                Text("$${"%.0f".format(teacher.hourlyRate)}/hr", style = MaterialTheme.typography.labelLarge, color = RoyalBlue, fontWeight = FontWeight.ExtraBold)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(
                                    onClick = { modalStartInBook = false; modalTeacher = teacher; vm.loadTeacherDetail(teacher.id) },
                                    modifier = Modifier.weight(1f)
                                ) { Text("View Profile") }
                                Button(
                                    onClick = { modalStartInBook = true; modalTeacher = teacher; vm.loadTeacherDetail(teacher.id) },
                                    modifier = Modifier.weight(1f)
                                ) { Text("Book Session") }
                            }
                        }
                    }
                }
            }
        }
    }

    modalTeacher?.let { teacher ->
        BookSessionModal(
            teacher = teacher,
            initialBookTab = modalStartInBook,
            vm = vm,
            onDismiss = { modalTeacher = null }
        )
    }
}

private data class AndroidOpenSlot(
    val startIso: String,
    val label: String,
    val isAvailable: Boolean,
    val reason: String? = null
)

private fun buildAndroidSlotsForDate(
    dateStr: String,
    availability: List<AvailabilitySlotDto>,
    busySlots: List<BusySlotDto>,
    durationMinutes: Int
): List<AndroidOpenSlot> {
    val targetDate = runCatching { LocalDate.parse(dateStr) }.getOrNull() ?: return emptyList()
    val dow = targetDate.dayOfWeek.value % 7 // Sunday = 0 .. Saturday = 6 matching DB
    val openRules = availability.filter {
        !it.isBlocked && ((it.isRecurring && it.dayOfWeek == dow) || (!it.isRecurring && it.specificDate == dateStr))
    }
    val blockedRules = availability.filter {
        it.isBlocked && ((it.isRecurring && it.dayOfWeek == dow) || (!it.isRecurring && it.specificDate == dateStr))
    }
    val rules = openRules.ifEmpty {
        listOf(
            AvailabilitySlotDto("f1", "", dow, dateStr, "09:00:00", "12:00:00", "UTC", false, false, 60),
            AvailabilitySlotDto("f2", "", dow, dateStr, "14:00:00", "18:00:00", "UTC", false, false, 60)
        )
    }

    val out = mutableListOf<AndroidOpenSlot>()
    val seen = mutableSetOf<String>()
    val nowMs = System.currentTimeMillis()
    val localZone = ZoneId.systemDefault()
    val localFmt = DateTimeFormatter.ofPattern("HH:mm")

    for (rule in rules) {
        val sp = rule.startTime.split(":")
        val ep = rule.endTime.split(":")
        var cursor = (sp.getOrNull(0)?.toIntOrNull() ?: 9) * 60 + (sp.getOrNull(1)?.toIntOrNull() ?: 0)
        val endMin = (ep.getOrNull(0)?.toIntOrNull() ?: 17) * 60 + (ep.getOrNull(1)?.toIntOrNull() ?: 0)
        while (cursor + durationMinutes <= endMin) {
            val h = cursor / 60
            val m = cursor % 60
            val startIso = "%sT%02d:%02d:00Z".format(dateStr, h, m)
            if (seen.add(startIso)) {
                val startMs = Instant.parse(startIso).toEpochMilli()
                val endMs = startMs + durationMinutes * 60_000L
                val conflict = when {
                    startMs <= nowMs + 5 * 60_000L -> "Past"
                    blockedRules.any { b ->
                        val bs = b.startTime.take(5)
                        val be = b.endTime.take(5)
                        val bStartMs = Instant.parse("${dateStr}T${bs}:00Z").toEpochMilli()
                        val bEndMs = Instant.parse("${dateStr}T${be}:00Z").toEpochMilli()
                        startMs < bEndMs && bStartMs < endMs
                    } -> "Blocked"
                    busySlots.any { b ->
                        val bStart = runCatching { Instant.parse(b.startAt).toEpochMilli() }.getOrDefault(0L)
                        val bEnd = runCatching { Instant.parse(b.endAt).toEpochMilli() }.getOrDefault(0L)
                        startMs < bEnd && bStart < endMs
                    } -> "Booked"
                    else -> null
                }
                val localTime = Instant.parse(startIso).atZone(localZone).format(localFmt)
                val utcTime = "%02d:%02d UTC".format(h, m)
                out += AndroidOpenSlot(startIso, "$localTime ($utcTime)", conflict == null, conflict)
            }
            cursor += minOf(60, durationMinutes)
        }
    }
    return out.sortedBy { it.startIso }
}

@Composable
fun BookSessionModal(
    teacher: TeacherProfileDto,
    initialBookTab: Boolean = true,
    vm: MentoraViewModel,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    var modalTab by remember(teacher.id, initialBookTab) { mutableIntStateOf(if (initialBookTab) 1 else 0) }
    val cal = remember { Calendar.getInstance().apply { add(Calendar.DAY_OF_MONTH, 1) } }
    var selectedYear by remember { mutableIntStateOf(cal.get(Calendar.YEAR)) }
    var selectedMonth by remember { mutableIntStateOf(cal.get(Calendar.MONTH)) }
    var selectedDay by remember { mutableIntStateOf(cal.get(Calendar.DAY_OF_MONTH)) }
    var duration by remember { mutableIntStateOf(60) }
    var notes by remember { mutableStateOf("") }
    var selectedProvider by remember { mutableStateOf("razorpay") }
    var selectedPayMethod by remember { mutableStateOf("upi") }
    var selectedSubjectId by remember(vm.teacherSubjects, vm.subjects) {
        mutableStateOf(vm.teacherSubjects.firstOrNull()?.subjectId ?: vm.subjects.firstOrNull()?.id.orEmpty())
    }
    var selectedSlotIso by remember { mutableStateOf("") }

    val dateStr = "%04d-%02d-%02d".format(selectedYear, selectedMonth + 1, selectedDay)
    val slots = remember(dateStr, vm.teacherAvailability, vm.selectedTeacherBusySlots, duration) {
        buildAndroidSlotsForDate(dateStr, vm.teacherAvailability, vm.selectedTeacherBusySlots, duration)
    }
    val effectiveSlot = slots.firstOrNull { it.startIso == selectedSlotIso && it.isAvailable }
        ?: slots.firstOrNull { it.isAvailable }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(teacher.profiles?.fullName ?: "Educator") },
        text = {
            Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
                    SegmentedButton(selected = modalTab == 0, onClick = { modalTab = 0 }, shape = SegmentedButtonDefaults.itemShape(0, 2)) { Text("Profile") }
                    SegmentedButton(selected = modalTab == 1, onClick = { modalTab = 1 }, shape = SegmentedButtonDefaults.itemShape(1, 2)) { Text("Book Now") }
                }

                if (modalTab == 0) {
                    Text(teacher.primaryQualification.ifBlank { teacher.headline }, fontWeight = FontWeight.Bold, color = RoyalBlue)
                    Text(teacher.bio.ifBlank { teacher.headline }, style = MaterialTheme.typography.bodySmall)
                    Text("Teaching Methodology", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                    Text(
                        teacher.teachingMethodology.ifBlank { "Structured diagnostic sessions, interactive problem solving, and targeted progress feedback." },
                        style = MaterialTheme.typography.bodySmall
                    )
                    Text("Languages: ${teacher.languages.joinToString(", ")} • Mode: ${teacher.teachingMode}", style = MaterialTheme.typography.labelMedium)
                    Text("Verified Reviews (${vm.reviews.size})", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                    vm.reviews.take(3).forEach { r ->
                        OutlinedCard { Column(Modifier.padding(10.dp)) { Text("${r.rating}★ • ${r.student?.fullName ?: "Student"}", fontWeight = FontWeight.Bold); Text(r.comment, style = MaterialTheme.typography.bodySmall) } }
                    }
                    Button(onClick = { modalTab = 1 }, modifier = Modifier.fillMaxWidth()) { Text("Continue to Booking →") }
                } else {
                    if (vm.subjects.isNotEmpty()) {
                        Text("Step 1 — Subject", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            items(vm.subjects.take(6)) { s ->
                                FilterChip(selected = selectedSubjectId == s.id, onClick = { selectedSubjectId = s.id }, label = { Text(s.name) })
                            }
                        }
                    }

                    Text("Step 2 — Date & Duration", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                    OutlinedButton(onClick = {
                        DatePickerDialog(context, { _, y, m, d ->
                            selectedYear = y; selectedMonth = m; selectedDay = d; selectedSlotIso = ""
                        }, selectedYear, selectedMonth, selectedDay).show()
                    }, modifier = Modifier.fillMaxWidth()) {
                        Text("Date: $dateStr")
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(30, 45, 60, 90).forEach { mins ->
                            FilterChip(selected = duration == mins, onClick = { duration = mins; selectedSlotIso = "" }, label = { Text("${mins}m") })
                        }
                    }

                    Text("Step 3 — Open Slots (${ZoneId.systemDefault().id})", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                    if (slots.none { it.isAvailable }) {
                        Text("No open slots on $dateStr. Choose another date.", color = ErrorRed, style = MaterialTheme.typography.bodySmall)
                    } else {
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            items(slots) { slot ->
                                FilterChip(
                                    enabled = slot.isAvailable,
                                    selected = effectiveSlot?.startIso == slot.startIso,
                                    onClick = { selectedSlotIso = slot.startIso },
                                    label = { Text(if (slot.isAvailable) slot.label else "${slot.label.take(5)} (${slot.reason})") }
                                )
                            }
                        }
                    }

                    OutlinedTextField(
                        value = notes,
                        onValueChange = { notes = it },
                        label = { Text("Learning goals / topic notes") },
                        modifier = Modifier.fillMaxWidth()
                    )
                    Text("Step 4 — Payment Gateway (Test Mode)", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(listOf("razorpay" to "Razorpay (INR)", "stripe" to "Stripe (USD)", "sandbox" to "Sandbox")) { (key, label) ->
                            FilterChip(
                                selected = selectedProvider == key,
                                onClick = { selectedProvider = key },
                                label = { Text(label) }
                            )
                        }
                    }
                    if (selectedProvider == "razorpay") {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("upi", "card", "netbanking").forEach { m ->
                                FilterChip(
                                    selected = selectedPayMethod == m,
                                    onClick = { selectedPayMethod = m },
                                    label = { Text(m.uppercase()) }
                                )
                            }
                        }
                    }
                    Text(
                        "Policy: 100% refund ≥24h notice, 50% refund 2–24h, non-refundable <2h.",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        },
        confirmButton = {
            if (modalTab == 1) {
                Button(
                    enabled = !vm.isActionLoading && selectedSubjectId.isNotBlank() && effectiveSlot != null,
                    onClick = {
                        val slotIso = effectiveSlot?.startIso ?: return@Button
                        vm.bookAndPaySession(
                            teacherId = teacher.id,
                            subjectId = selectedSubjectId,
                            startAtIso = slotIso,
                            durationMinutes = duration,
                            notes = notes,
                            provider = selectedProvider,
                            paymentMethod = selectedPayMethod,
                            onDone = onDismiss
                        )
                    }
                ) {
                    Text("Confirm & Pay ($${"%.2f".format(teacher.hourlyRate * (duration / 60.0))})")
                }
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Close") } }
    )
}

@Composable
fun StudentScheduleTab(vm: MentoraViewModel) {
    var subTab by remember { mutableIntStateOf(0) }
    val context = LocalContext.current
    var reviewBooking by remember { mutableStateOf<BookingDto?>(null) }
    var ratingInput by remember { mutableIntStateOf(5) }
    var reviewComment by remember { mutableStateOf("") }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Schedule & Classroom", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
            SegmentedButton(selected = subTab == 0, onClick = { subTab = 0 }, shape = SegmentedButtonDefaults.itemShape(0, 3)) { Text("Bookings") }
            SegmentedButton(selected = subTab == 1, onClick = { subTab = 1 }, shape = SegmentedButtonDefaults.itemShape(1, 3)) { Text("Classes") }
            SegmentedButton(selected = subTab == 2, onClick = { subTab = 2 }, shape = SegmentedButtonDefaults.itemShape(2, 3)) { Text("Materials") }
        }

        when (subTab) {
            0 -> {
                if (vm.bookings.isEmpty()) {
                    EmptyStateCard("No bookings yet", "Your booked and completed sessions appear here.", Icons.Rounded.BookmarkBorder)
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(vm.bookings, key = { it.id }) { b ->
                            BookingItemCard(
                                booking = b,
                                onCancel = { reason -> vm.cancelBooking(b.id, reason) },
                                onReschedule = { newIso -> vm.rescheduleBooking(b.id, newIso) },
                                onReview = if (b.status == "completed") { { reviewBooking = b } } else null
                            )
                        }
                    }
                }
            }
            1 -> {
                if (vm.classes.isEmpty()) {
                    EmptyStateCard("No live classes yet", "Confirmed bookings automatically generate live video classrooms.", Icons.Rounded.VideoCameraFront)
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(vm.classes, key = { it.id }) { cls ->
                            ElevatedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        Text(cls.title, fontWeight = FontWeight.Bold)
                                        StatusPill(cls.status)
                                    }
                                    Text("Room: ${cls.roomCode} • ${cls.scheduledStart.take(16).replace('T', ' ')} UTC", style = MaterialTheme.typography.bodySmall)
                                    if (cls.sessionSummary.isNotBlank()) {
                                        Text("Teacher Feedback: ${cls.sessionSummary}", style = MaterialTheme.typography.bodySmall, color = RoyalBlue)
                                    }
                                    if (cls.status != "ended") {
                                        Button(
                                            onClick = {
                                                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(cls.meetingUrl))
                                                context.startActivity(intent)
                                            },
                                            modifier = Modifier.fillMaxWidth()
                                        ) {
                                            Icon(Icons.Rounded.VideoCall, null)
                                            Spacer(Modifier.width(6.dp))
                                            Text(if (cls.status == "live") "Join Live Class Now" else "Enter Classroom")
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            2 -> {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(vm.materials, key = { it.id }) { m ->
                        OutlinedCard(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(m.title, fontWeight = FontWeight.Bold)
                                Text(m.description.ifBlank { m.fileName }, style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                    items(vm.assignments, key = { it.id }) { a ->
                        ElevatedCard(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("Assignment: ${a.title}", fontWeight = FontWeight.Bold)
                                Text("Due: ${a.dueAt.take(10)} • Max ${a.maxScore} pts", style = MaterialTheme.typography.labelMedium, color = AccentPurple)
                                Text(a.instructions, style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
        }
    }

    reviewBooking?.let { booking ->
        AlertDialog(
            onDismissRequest = { reviewBooking = null },
            title = { Text("Rate Session") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        (1..5).forEach { star ->
                            FilterChip(selected = ratingInput == star, onClick = { ratingInput = star }, label = { Text("${star}★") })
                        }
                    }
                    OutlinedTextField(value = reviewComment, onValueChange = { reviewComment = it }, label = { Text("Share feedback") }, minLines = 3)
                }
            },
            confirmButton = {
                Button(onClick = {
                    vm.submitReview(booking.id, booking.teacherId, ratingInput, reviewComment)
                    reviewBooking = null
                    reviewComment = ""
                }) { Text("Submit Review") }
            },
            dismissButton = { TextButton(onClick = { reviewBooking = null }) { Text("Cancel") } }
        )
    }
}

@Composable
fun BookingItemCard(
    booking: BookingDto,
    onCancel: ((String) -> Unit)? = null,
    onReschedule: ((String) -> Unit)? = null,
    onReview: (() -> Unit)? = null
) {
    val context = LocalContext.current
    val localLabel = remember(booking.startAt) {
        runCatching {
            Instant.parse(booking.startAt)
                .atZone(ZoneId.systemDefault())
                .format(DateTimeFormatter.ofPattern("MMM dd, HH:mm"))
        }.getOrElse { booking.startAt.take(16).replace('T', ' ') }
    }
    var showReschedConfirm by remember { mutableStateOf<String?>(null) }

    showReschedConfirm?.let { iso ->
        AlertDialog(
            onDismissRequest = { showReschedConfirm = null },
            title = { Text("Confirm Reschedule") },
            text = { Text("Request moving session ${booking.bookingRef.ifBlank { "" }} to $iso?") },
            confirmButton = {
                Button(onClick = {
                    onReschedule?.invoke(iso)
                    showReschedConfirm = null
                }) { Text("Request Move") }
            },
            dismissButton = { TextButton(onClick = { showReschedConfirm = null }) { Text("Cancel") } }
        )
    }

    ElevatedCard(shape = RoundedCornerShape(16.dp), modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(booking.subjects?.name ?: "Tutoring Session", fontWeight = FontWeight.Bold)
                    if (booking.bookingRef.isNotBlank()) {
                        Text("Ref: ${booking.bookingRef}", style = MaterialTheme.typography.labelSmall, color = RoyalBlue)
                    }
                }
                StatusPill(booking.status)
            }
            Text("Teacher: ${booking.teacher?.fullName ?: "Educator"} • ${booking.durationMinutes} min", style = MaterialTheme.typography.bodySmall)
            Text("Local: $localLabel • $${"%.2f".format(booking.totalAmount)}", style = MaterialTheme.typography.labelMedium, color = RoyalBlue)
            if (booking.status == "cancelled" || booking.status == "rejected") {
                OutlinedCard(shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            if (booking.status == "rejected") "Booking Declined by Teacher" else "Booking Cancelled",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = WarningAmber
                        )
                        Text(
                            "Policy: ${(booking.cancellationPolicyApplied ?: "standard").replace('_', ' ')} • Refund $${"%.2f".format(booking.refundAmount)}",
                            style = MaterialTheme.typography.labelSmall
                        )
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (onReschedule != null && booking.status in listOf("pending", "confirmed", "rescheduled")) {
                    OutlinedButton(onClick = {
                        val cal = Calendar.getInstance().apply { add(Calendar.DAY_OF_MONTH, 1) }
                        DatePickerDialog(context, { _, y, m, d ->
                            TimePickerDialog(context, { _, h, min ->
                                val ldt = LocalDateTime.of(y, m + 1, d, h, min)
                                showReschedConfirm = ldt.atOffset(ZoneOffset.UTC).format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
                            }, 14, 0, true).show()
                        }, cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH)).show()
                    }) { Text("Reschedule") }
                }
                if (onCancel != null && booking.status in listOf("pending", "confirmed", "rescheduled")) {
                    OutlinedButton(onClick = { onCancel("Cancelled from Android app") }) {
                        Text("Cancel")
                    }
                }
                if (onReview != null) {
                    Button(onClick = onReview) { Text("Leave Review") }
                }
            }
        }
    }
}

@Composable
fun StudentAiTab(vm: MentoraViewModel, onGoExplore: () -> Unit) {
    var aiSubTab by remember { mutableIntStateOf(0) }
    var promptDraft by remember { mutableStateOf("") }
    var intent by remember { mutableStateOf("general") }

    var matchSubj by remember { mutableStateOf("") }
    var matchLang by remember { mutableStateOf("English") }
    var matchBudget by remember { mutableStateOf("80") }

    var planSubject by remember { mutableStateOf(vm.subjects.firstOrNull()?.name ?: "Mathematics") }
    var planLevel by remember { mutableStateOf("Undergraduate") }
    var planObjective by remember { mutableStateOf("") }
    var planDate by remember { mutableStateOf("2026-12-30") }
    var planHours by remember { mutableStateOf("6") }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Rounded.AutoAwesome, contentDescription = null, tint = AccentPurple)
            Text("MENTORA AI Assistant", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
        }
        OutlinedCard(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
            Text(
                "AI suggestions support self-study and are clearly separated from verified educator guidance. Optional module.",
                style = MaterialTheme.typography.labelSmall,
                modifier = Modifier.padding(10.dp),
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }

        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            items(listOf(0 to "AI Chat", 1 to "Smart Match", 2 to "Study Plan", 3 to "Post-Class")) { (idx, label) ->
                FilterChip(selected = aiSubTab == idx, onClick = { aiSubTab = idx }, label = { Text(label) })
            }
        }

        when (aiSubTab) {
            0 -> {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(
                        listOf(
                            "Explain eigenvalues intuitively" to "explain",
                            "Generate 3 calculus practice questions" to "practice_questions",
                            "Draft questions for my teacher" to "teacher_questions"
                        )
                    ) { (text, i) ->
                        AssistChip(onClick = { promptDraft = text; intent = i }, label = { Text(text) })
                    }
                }
                LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (vm.aiMessages.isEmpty()) {
                        item {
                            EmptyStateCard("Ask MENTORA AI", "Get explanations, practice questions, exam prep, or questions for your teacher.", Icons.Rounded.AutoAwesome)
                        }
                    } else {
                        items(vm.aiMessages, key = { it.id }) { m ->
                            ElevatedCard(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                        StatusPill(if (m.role == "user") "you" else "ai_suggestion")
                                        if (m.role == "assistant") {
                                            TextButton(onClick = { vm.toggleSaveAiMessage(m.id, !m.isSaved) }) {
                                                Text(if (m.isSaved) "Saved ★" else "Save ☆")
                                            }
                                        }
                                    }
                                    Text(m.content, style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = promptDraft,
                        onValueChange = { promptDraft = it },
                        placeholder = { Text("Ask study question...") },
                        modifier = Modifier.weight(1f),
                        singleLine = true
                    )
                    Button(
                        enabled = !vm.isActionLoading && promptDraft.isNotBlank(),
                        onClick = { vm.askAiAssistant(promptDraft, intent); promptDraft = "" }
                    ) { Text("Ask") }
                    TextButton(onClick = vm::clearUnsavedAiMessages) { Text("Clear") }
                }
            }
            1 -> {
                OutlinedTextField(value = matchSubj, onValueChange = { matchSubj = it }, label = { Text("Subject / Topic") }, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = matchLang, onValueChange = { matchLang = it }, label = { Text("Language") }, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = matchBudget, onValueChange = { matchBudget = it }, label = { Text("Max $/hr") }, modifier = Modifier.weight(1f))
                }
                val budgetCap = matchBudget.toDoubleOrNull() ?: 9999.0
                val matches = vm.teachers.filter { t ->
                    t.verificationStatus == "approved" &&
                        t.hourlyRate <= budgetCap &&
                        (matchLang.isBlank() || t.languages.any { it.contains(matchLang, ignoreCase = true) }) &&
                        (matchSubj.isBlank() || t.headline.contains(matchSubj, ignoreCase = true) || t.primaryQualification.contains(matchSubj, ignoreCase = true))
                }
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(matches, key = { it.id }) { t ->
                        ElevatedCard(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(t.profiles?.fullName ?: "Verified Educator", fontWeight = FontWeight.Bold)
                                Text("${t.primaryQualification.ifBlank { t.headline }} • ${"%.1f".format(t.ratingAvg)}★ (${t.reviewCount}) • ${t.yearsExperience} yrs • $${"%.0f".format(t.hourlyRate)}/hr", style = MaterialTheme.typography.bodySmall)
                                Text("Why recommended: Verified credentials, speaks ${t.languages.joinToString(", ")}, within $${matchBudget}/hr budget.", style = MaterialTheme.typography.labelSmall, color = SuccessGreen)
                                Button(onClick = onGoExplore, modifier = Modifier.fillMaxWidth()) { Text("View & Book in Find Teachers") }
                            }
                        }
                    }
                }
            }
            2 -> {
                OutlinedTextField(value = planSubject, onValueChange = { planSubject = it }, label = { Text("Subject") }, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = planObjective, onValueChange = { planObjective = it }, label = { Text("Learning Objective") }, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = planDate, onValueChange = { planDate = it }, label = { Text("Target Date (YYYY-MM-DD)") }, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = planHours, onValueChange = { planHours = it }, label = { Text("Hrs/Wk") }, modifier = Modifier.weight(1f))
                }
                Button(
                    enabled = planObjective.isNotBlank(),
                    onClick = {
                        vm.generateAiStudyPlan(planSubject, planLevel, planObjective, planDate, planHours.toIntOrNull() ?: 6)
                        planObjective = ""
                    },
                    modifier = Modifier.fillMaxWidth()
                ) { Text("Generate Study Plan") }
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(vm.aiStudyPlans, key = { it.id }) { pl ->
                        ElevatedCard(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text("${pl.subject} — ${pl.learningObjective}", fontWeight = FontWeight.Bold)
                                pl.planItems.forEach { ms ->
                                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable { vm.toggleAiPlanMilestone(pl.id, ms.id, !ms.completed) }) {
                                        Checkbox(checked = ms.completed, onCheckedChange = { vm.toggleAiPlanMilestone(pl.id, ms.id, it) })
                                        Text("${ms.weekLabel}: ${ms.title}", style = MaterialTheme.typography.bodySmall)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            else -> {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    item { Text("Verified Teacher Notes", fontWeight = FontWeight.Bold, color = SuccessGreen) }
                    items(vm.classes.take(4), key = { it.id }) { cls ->
                        ElevatedCard(shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(cls.title, fontWeight = FontWeight.Bold)
                                Text(cls.sessionSummary.ifBlank { "No teacher summary added yet." }, style = MaterialTheme.typography.bodySmall)
                                OutlinedButton(onClick = { vm.generatePostClassRevision(cls.id, cls.title) }) {
                                    Text("Generate AI Revision Objectives")
                                }
                            }
                        }
                    }
                    item { Text("Tracked Learning Objectives (${vm.aiObjectives.size})", fontWeight = FontWeight.Bold) }
                    items(vm.aiObjectives, key = { it.id }) { obj ->
                        OutlinedCard(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth().clickable { vm.toggleAiObjective(obj.id, !obj.isCompleted) }) {
                            Row(modifier = Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(checked = obj.isCompleted, onCheckedChange = { vm.toggleAiObjective(obj.id, it) })
                                Text(obj.title, style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
        }
    }
}
