package com.mentora.app.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.mentora.app.R
import com.mentora.app.ui.MentoraViewModel
import com.mentora.app.ui.components.MentoraLogoHeader
import com.mentora.app.ui.theme.*

private data class OnboardingSlideData(
    val step: String,
    val title: String,
    val subtitle: String,
    val points: List<String>,
    val drawableRes: Int
)

private val ONBOARDING_SLIDES = listOf(
    OnboardingSlideData(
        step = "Step 1 of 4",
        title = "Welcome to MENTORA",
        subtitle = "Connect with admin-verified educators across Mathematics, Computing, Sciences, and Languages.",
        points = listOf("Verified credentials", "Transparent hourly rates", "Consistent Web & Android sync"),
        drawableRes = R.drawable.hero_learning
    ),
    OnboardingSlideData(
        step = "Step 2 of 4",
        title = "Conflict-Free Scheduling",
        subtitle = "Select subjects, local timezone slots, and pay safely with Razorpay UPI or Stripe.",
        points = listOf("Atomic double-booking locks", "Clear tiered cancellation policy", "Instant digital receipts"),
        drawableRes = R.drawable.academic_growth
    ),
    OnboardingSlideData(
        step = "Step 3 of 4",
        title = "Live Classrooms & Chat",
        subtitle = "Join booking-secured video sessions, exchange chat attachments, and download materials.",
        points = listOf("Protected Jitsi video rooms", "Real-time Firebase sync", "Push alerts & reminders"),
        drawableRes = R.drawable.hero_learning
    ),
    OnboardingSlideData(
        step = "Step 4 of 4",
        title = "Guided Learning with MENTORA AI",
        subtitle = "Build weekly study plans, practice revision prompts, and get verified educator matches.",
        points = listOf("Optional AI assistant", "Grounded teacher matching", "Track progress milestones"),
        drawableRes = R.drawable.academic_growth
    )
)

@Composable
fun OnboardingScreen(vm: MentoraViewModel) {
    var page by remember { mutableIntStateOf(0) }
    val slide = ONBOARDING_SLIDES[page]

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            MentoraLogoHeader()
            TextButton(onClick = vm::completeOnboarding) {
                Text("Skip", fontWeight = FontWeight.Bold)
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            ElevatedCard(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
                Column {
                    Image(
                        painter = painterResource(id = slide.drawableRes),
                        contentDescription = slide.title,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(210.dp)
                    )
                    Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        AssistChip(onClick = {}, label = { Text(slide.step, fontWeight = FontWeight.Bold) })
                        Text(slide.title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold)
                        Text(
                            slide.subtitle,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        HorizontalDivider()
                        slide.points.forEach { pt ->
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Rounded.CheckCircle, null, tint = SuccessGreen, modifier = Modifier.size(18.dp))
                                Text(pt, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium)
                            }
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                ONBOARDING_SLIDES.indices.forEach { idx ->
                    Box(
                        modifier = Modifier
                            .padding(horizontal = 4.dp)
                            .height(8.dp)
                            .width(if (idx == page) 24.dp else 8.dp)
                            .clip(CircleShape)
                            .background(if (idx == page) RoyalBlue else MaterialTheme.colorScheme.outlineVariant)
                    )
                }
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            OutlinedButton(
                enabled = page > 0,
                onClick = { page = (page - 1).coerceAtLeast(0) },
                shape = RoundedCornerShape(14.dp)
            ) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, null)
                Spacer(Modifier.width(6.dp))
                Text("Back")
            }

            if (page < ONBOARDING_SLIDES.lastIndex) {
                Button(
                    onClick = { page = (page + 1).coerceAtMost(ONBOARDING_SLIDES.lastIndex) },
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Text("Next")
                    Spacer(Modifier.width(6.dp))
                    Icon(Icons.AutoMirrored.Rounded.ArrowForward, null)
                }
            } else {
                Button(
                    onClick = vm::completeOnboarding,
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Text("Get Started")
                    Spacer(Modifier.width(6.dp))
                    Icon(Icons.AutoMirrored.Rounded.ArrowForward, null)
                }
            }
        }
    }
}

@Composable
fun InternetDisconnectedBanner(onRetry: () -> Unit) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 6.dp),
        colors = CardDefaults.cardColors(containerColor = ErrorRed.copy(alpha = 0.14f)),
        shape = RoundedCornerShape(14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Icon(Icons.Rounded.WifiOff, contentDescription = null, tint = ErrorRed)
            Column(modifier = Modifier.weight(1f)) {
                Text("Internet Disconnected", fontWeight = FontWeight.Bold, color = ErrorRed)
                Text(
                    "Live booking, payments, and Firestore sync are paused until connected.",
                    style = MaterialTheme.typography.labelSmall,
                    color = ErrorRed
                )
            }
            TextButton(onClick = onRetry) {
                Text("Retry", color = ErrorRed, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
fun AccountSuspendedScreen(email: String?, onBackToLogin: () -> Unit) {
    val context = LocalContext.current
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        ElevatedCard(shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(64.dp)
                        .clip(RoundedCornerShape(18.dp))
                        .background(ErrorRed.copy(alpha = 0.14f)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Rounded.Block, null, tint = ErrorRed, modifier = Modifier.size(34.dp))
                }
                Text("Account Suspended", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold)
                if (!email.isNullOrBlank()) {
                    Text(email, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Text(
                    "Access to MENTORA bookings, messaging, classes, and payouts has been paused by Trust & Safety moderation.",
                    textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Button(
                    onClick = {
                        val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:support@mentora.edu")).apply {
                            putExtra(Intent.EXTRA_SUBJECT, "Account Suspension Review (${email ?: "User"})")
                        }
                        runCatching { context.startActivity(intent) }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Icon(Icons.Rounded.Email, null)
                    Spacer(Modifier.width(8.dp))
                    Text("Contact Support / Appeal")
                }
                OutlinedButton(
                    onClick = onBackToLogin,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Text("Back to Sign In")
                }
            }
        }
    }
}

private val HELP_FAQS = listOf(
    "Double-Booking Prevention" to "Bookings lock teacher time slots atomically in UTC so overlapping slots cannot be double-booked.",
    "Payment Failures & Retries" to "If a Razorpay or Stripe payment declines, use Retry Payment with another method without losing your booking.",
    "Tiered Cancellation Rules" to "24h+ notice: 100% refund • 2–24h: 50% refund • Under 2h: 0% • Teacher/Admin cancel: 100%.",
    "Teacher Verification" to "Teachers remain in Pending Verification until approved by an Admin. Rejected profiles show clear feedback and resubmit controls.",
    "Live Video Classrooms" to "Booked classes open secured Jitsi rooms only for enrolled participants. Cancelled bookings revoke entry."
)

@Composable
fun LegalAndHelpDialog(initialTab: Int = 0, onDismiss: () -> Unit) {
    var tab by remember(initialTab) { mutableIntStateOf(initialTab.coerceIn(0, 3)) }
    var search by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Help Centre & Platform Policies", fontWeight = FontWeight.Bold) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
                    SegmentedButton(selected = tab == 0, onClick = { tab = 0 }, shape = SegmentedButtonDefaults.itemShape(0, 4)) { Text("Help") }
                    SegmentedButton(selected = tab == 1, onClick = { tab = 1 }, shape = SegmentedButtonDefaults.itemShape(1, 4)) { Text("Privacy") }
                    SegmentedButton(selected = tab == 2, onClick = { tab = 2 }, shape = SegmentedButtonDefaults.itemShape(2, 4)) { Text("Terms") }
                    SegmentedButton(selected = tab == 3, onClick = { tab = 3 }, shape = SegmentedButtonDefaults.itemShape(3, 4)) { Text("Cancel") }
                }

                when (tab) {
                    0 -> {
                        OutlinedTextField(
                            value = search,
                            onValueChange = { search = it },
                            placeholder = { Text("Search Help Centre...") },
                            leadingIcon = { Icon(Icons.Rounded.Search, null) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        val q = search.trim().lowercase()
                        val list = HELP_FAQS.filter {
                            q.isBlank() || it.first.lowercase().contains(q) || it.second.lowercase().contains(q)
                        }
                        list.forEach { (title, body) ->
                            OutlinedCard(shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth()) {
                                Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(title, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelLarge)
                                    Text(body, style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                    }
                    1 -> {
                        Text("Privacy Policy", fontWeight = FontWeight.Bold, color = RoyalBlue)
                        Text(
                            "MENTORA stores only essential academic profiles, bookings, and communication records on Google Firebase (mentora-883e8). " +
                                "Teacher verification documents remain strictly private to the teacher and active administrators. Zero raw card credentials are stored on MENTORA servers.",
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                    2 -> {
                        Text("Terms & Conditions", fontWeight = FontWeight.Bold, color = RoyalBlue)
                        Text(
                            "Students and teachers hold distinct accounts. Teachers must pass administrator credential verification before public listing or paid bookings. " +
                                "MENTORA AI provides supplementary study assistance and does not replace certified instructor guidance. Harassment or bypass of platform safety results in suspension.",
                            style = MaterialTheme.typography.bodySmall
                        )
                    }
                    else -> {
                        Text("Booking & Cancellation Policy", fontWeight = FontWeight.Bold, color = RoyalBlue)
                        Text("• 24+ hours before start: 100% Refund", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                        Text("• 2 to 24 hours before start: 50% Refund", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                        Text("• Under 2 hours notice: 0% Refund", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                        Text("• Teacher / Admin cancellation: 100% Refund anytime", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        },
        confirmButton = { Button(onClick = onDismiss) { Text("Close") } }
    )
}

@Composable
fun BookingOutcomeDialogs(vm: MentoraViewModel, onGoSchedule: () -> Unit) {
    vm.latestBookingSuccess?.let { info ->
        AlertDialog(
            onDismissRequest = { vm.dismissOutcomes() },
            icon = { Icon(Icons.Rounded.CheckCircle, null, tint = SuccessGreen, modifier = Modifier.size(40.dp)) },
            title = { Text("Booking Successful!", fontWeight = FontWeight.ExtraBold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Your tutoring appointment is reserved and confirmed.")
                    Text("Reference: ${info.bookingRef}", fontWeight = FontWeight.Bold, color = RoyalBlue)
                    Text("Receipt: ${info.receiptNumber} (${info.provider.uppercase()})", style = MaterialTheme.typography.bodySmall)
                }
            },
            confirmButton = {
                Button(onClick = {
                    vm.dismissOutcomes()
                    onGoSchedule()
                }) { Text("View My Schedule") }
            },
            dismissButton = {
                TextButton(onClick = vm::dismissOutcomes) { Text("Done") }
            }
        )
    }

    vm.latestBookingCancelled?.let { info ->
        AlertDialog(
            onDismissRequest = vm::dismissOutcomes,
            icon = { Icon(Icons.Rounded.EventBusy, null, tint = WarningAmber, modifier = Modifier.size(40.dp)) },
            title = { Text("Booking Cancelled", fontWeight = FontWeight.ExtraBold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Booking ${info.bookingRef} has been cancelled and the teacher slot has been released.")
                    Text("Policy: ${(info.policy ?: "standard_policy").replace('_', ' ')}", fontWeight = FontWeight.SemiBold)
                    Text("Refund Amount: $${"%.2f".format(info.refundAmount)}", color = RoyalBlue, fontWeight = FontWeight.Bold)
                }
            },
            confirmButton = {
                Button(onClick = vm::dismissOutcomes) { Text("Okay") }
            }
        )
    }

    vm.latestPaymentFailed?.let { fail ->
        AlertDialog(
            onDismissRequest = vm::dismissOutcomes,
            icon = { Icon(Icons.Rounded.Warning, null, tint = ErrorRed, modifier = Modifier.size(40.dp)) },
            title = { Text("Payment Failed — Retry", fontWeight = FontWeight.ExtraBold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Your booking slot was created safely, but checkout failed:", style = MaterialTheme.typography.bodySmall)
                    Text(fail.errorReason, color = ErrorRed, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                    Text("Retry with another payment method below:", style = MaterialTheme.typography.bodySmall)
                }
            },
            confirmButton = {
                Button(onClick = {
                    vm.dismissOutcomes()
                    vm.retryPayment(fail.bookingId, "razorpay", "upi")
                }) { Text("Retry Razorpay UPI") }
            },
            dismissButton = {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    TextButton(onClick = {
                        vm.dismissOutcomes()
                        vm.retryPayment(fail.bookingId, "stripe", "card")
                    }) { Text("Retry Stripe") }
                    TextButton(onClick = vm::dismissOutcomes) { Text("Later") }
                }
            }
        )
    }
}
