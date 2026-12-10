package com.mentora.app.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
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
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.mentora.app.R
import com.mentora.app.ui.MentoraViewModel
import com.mentora.app.ui.components.BannerAlert
import com.mentora.app.ui.components.MentoraLogoHeader
import com.mentora.app.ui.theme.SuccessGreen
import com.mentora.app.ui.theme.WarningAmber

enum class AuthMode { LOGIN, STUDENT_REGISTER, TEACHER_REGISTER, FORGOT_PASSWORD }

private val ONBOARDING_SUBJECTS = listOf(
    "Calculus & Linear Algebra",
    "Data Structures & Algorithms",
    "Full-Stack Web Engineering",
    "Quantum & Classical Physics",
    "Academic Writing & Literature"
)

@Composable
fun AuthScreen(vm: MentoraViewModel) {
    var mode by remember { mutableStateOf(AuthMode.LOGIN) }
    var legalDialogTab by remember { mutableStateOf<Int?>(null) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var fullName by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }

    // Student fields
    var school by remember { mutableStateOf("") }
    var course by remember { mutableStateOf("") }
    var gradeLevel by remember { mutableStateOf("Undergraduate") }
    var academicYear by remember { mutableStateOf("2nd Year") }
    var selectedSubjects by remember { mutableStateOf(listOf("Calculus & Linear Algebra")) }

    // Teacher fields
    var qualification by remember { mutableStateOf("") }
    var experience by remember { mutableStateOf("3") }
    var bio by remember { mutableStateOf("") }
    var languages by remember { mutableStateOf("English") }
    var hourlyRate by remember { mutableStateOf("45") }
    var teachingMode by remember { mutableStateOf("online") }
    var availability by remember { mutableStateOf("Mon-Fri 09:00-17:00 UTC") }
    var pickedAvatarUri by remember { mutableStateOf<Uri?>(null) }
    var pickedDocUri by remember { mutableStateOf<Uri?>(null) }
    val context = LocalContext.current

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { pickedAvatarUri = it }
    val docPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { pickedDocUri = it }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        MentoraLogoHeader()

        ElevatedCard(
            shape = RoundedCornerShape(20.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column {
                Image(
                    painter = painterResource(id = R.drawable.hero_learning),
                    contentDescription = "MENTORA live tutoring illustration",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(140.dp)
                        .clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp))
                )
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        "Learn Better. Connect Smarter. Grow Together.",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        "Verified educators, conflict-free bookings, and live interactive classrooms.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        if (!vm.isFirebaseConfigured) {
            Card(
                colors = CardDefaults.cardColors(containerColor = WarningAmber.copy(alpha = 0.14f)),
                shape = RoundedCornerShape(14.dp)
            ) {
                Row(
                    modifier = Modifier.padding(14.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Rounded.Warning, contentDescription = null, tint = WarningAmber)
                    Text(
                        "Add android/app/google-services.json (project mentora-883e8) or set MENTORA_FIREBASE_API_KEY and MENTORA_FIREBASE_APP_ID in android/gradle.properties to connect live Firebase Auth & Firestore.",
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        }

        vm.errorMessage?.let { BannerAlert(it, isError = true, onDismiss = vm::clearBanners) }
        vm.successMessage?.let { BannerAlert(it, isError = false, onDismiss = vm::clearBanners) }

        SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
            SegmentedButton(
                selected = mode == AuthMode.LOGIN,
                onClick = { mode = AuthMode.LOGIN; vm.clearBanners() },
                shape = SegmentedButtonDefaults.itemShape(0, 3)
            ) { Text("Login") }
            SegmentedButton(
                selected = mode == AuthMode.STUDENT_REGISTER,
                onClick = { mode = AuthMode.STUDENT_REGISTER; vm.clearBanners() },
                shape = SegmentedButtonDefaults.itemShape(1, 3)
            ) { Text("Student") }
            SegmentedButton(
                selected = mode == AuthMode.TEACHER_REGISTER,
                onClick = { mode = AuthMode.TEACHER_REGISTER; vm.clearBanners() },
                shape = SegmentedButtonDefaults.itemShape(2, 3)
            ) { Text("Teacher") }
        }

        ElevatedCard(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(
                    text = when (mode) {
                        AuthMode.LOGIN -> "Sign in to MENTORA"
                        AuthMode.STUDENT_REGISTER -> "Create Student Account"
                        AuthMode.TEACHER_REGISTER -> "Apply as Verified Educator"
                        AuthMode.FORGOT_PASSWORD -> "Reset Your Password"
                    },
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )

                if (mode == AuthMode.STUDENT_REGISTER || mode == AuthMode.TEACHER_REGISTER) {
                    OutlinedButton(onClick = { avatarPicker.launch("image/*") }, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Rounded.AccountCircle, null)
                        Spacer(Modifier.width(6.dp))
                        Text(if (pickedAvatarUri != null) "Profile Image Selected" else "Pick Profile Image (Optional)")
                    }
                    OutlinedTextField(
                        value = fullName,
                        onValueChange = { fullName = it },
                        label = { Text("Full Name *") },
                        leadingIcon = { Icon(Icons.Rounded.Person, null) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = phone,
                        onValueChange = { phone = it },
                        label = { Text("Phone Number *") },
                        leadingIcon = { Icon(Icons.Rounded.Phone, null) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                OutlinedTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = { Text("Email Address *") },
                    leadingIcon = { Icon(Icons.Rounded.Email, null) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                if (mode != AuthMode.FORGOT_PASSWORD) {
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("Password (min 8 chars) *") },
                        leadingIcon = { Icon(Icons.Rounded.Lock, null) },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }

                if (mode == AuthMode.STUDENT_REGISTER) {
                    OutlinedTextField(value = school, onValueChange = { school = it }, label = { Text("College / School *") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = course, onValueChange = { course = it }, label = { Text("Course / Major *") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = gradeLevel, onValueChange = { gradeLevel = it }, label = { Text("Education Level") }, singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedTextField(value = academicYear, onValueChange = { academicYear = it }, label = { Text("Academic Year") }, singleLine = true, modifier = Modifier.weight(1f))
                    }
                } else if (mode == AuthMode.TEACHER_REGISTER) {
                    OutlinedTextField(value = qualification, onValueChange = { qualification = it }, label = { Text("Qualification (e.g., PhD Mathematics) *") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = experience, onValueChange = { experience = it }, label = { Text("Experience (yrs)") }, singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedTextField(value = hourlyRate, onValueChange = { hourlyRate = it }, label = { Text("Hourly Price ($)") }, singleLine = true, modifier = Modifier.weight(1f))
                    }
                    OutlinedTextField(value = languages, onValueChange = { languages = it }, label = { Text("Languages (comma separated)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("online", "in_person", "hybrid").forEach { m ->
                            FilterChip(selected = teachingMode == m, onClick = { teachingMode = m }, label = { Text(m.replace('_', ' ')) })
                        }
                    }
                    OutlinedTextField(value = availability, onValueChange = { availability = it }, label = { Text("Availability Window *") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = bio, onValueChange = { bio = it }, label = { Text("Professional Biography *") }, minLines = 2, modifier = Modifier.fillMaxWidth())
                    OutlinedButton(onClick = { docPicker.launch("*/*") }, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Rounded.UploadFile, null)
                        Spacer(Modifier.width(6.dp))
                        Text(if (pickedDocUri != null) "Verification Document Attached" else "Attach Verification Document *")
                    }
                    if (pickedDocUri != null) {
                        Text("Credential ready for upload after verification.", style = MaterialTheme.typography.labelSmall, color = SuccessGreen)
                    }
                }

                if (mode == AuthMode.STUDENT_REGISTER || mode == AuthMode.TEACHER_REGISTER) {
                    Text(
                        if (mode == AuthMode.STUDENT_REGISTER) "Preferred Subjects" else "Subjects Taught",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold
                    )
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(ONBOARDING_SUBJECTS) { s ->
                            val selected = selectedSubjects.contains(s)
                            FilterChip(
                                selected = selected,
                                onClick = {
                                    selectedSubjects = if (selected) selectedSubjects - s else selectedSubjects + s
                                },
                                label = { Text(s) }
                            )
                        }
                    }
                }

                Button(
                    onClick = {
                        fun readUri(uri: Uri?): Triple<ByteArray?, String?, String> {
                            if (uri == null) return Triple(null, null, "application/octet-stream")
                            val bytes = runCatching { context.contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull()
                            val mime = context.contentResolver.getType(uri) ?: "application/octet-stream"
                            val name = uri.lastPathSegment?.substringAfterLast('/') ?: "upload.bin"
                            return Triple(bytes, name, mime)
                        }
                        when (mode) {
                            AuthMode.LOGIN -> vm.signIn(email, password)
                            AuthMode.STUDENT_REGISTER -> {
                                val (avBytes, avName, avMime) = readUri(pickedAvatarUri)
                                vm.signUpStudent(
                                    email = email,
                                    password = password,
                                    fullName = fullName,
                                    phone = phone,
                                    school = school,
                                    course = course,
                                    gradeLevel = gradeLevel,
                                    academicYear = academicYear,
                                    preferredSubjects = selectedSubjects,
                                    avatarBytes = avBytes,
                                    avatarName = avName,
                                    avatarMime = avMime
                                )
                            }
                            AuthMode.TEACHER_REGISTER -> {
                                val (avBytes, avName, avMime) = readUri(pickedAvatarUri)
                                val (docBytes, docName, docMime) = readUri(pickedDocUri)
                                vm.signUpTeacher(
                                    email = email,
                                    password = password,
                                    fullName = fullName,
                                    phone = phone,
                                    qualification = qualification,
                                    yearsExperience = experience.toIntOrNull() ?: 1,
                                    bio = bio,
                                    languages = languages.split(",").map { it.trim() }.filter { it.isNotEmpty() },
                                    hourlyRate = hourlyRate.toDoubleOrNull() ?: 35.0,
                                    teachingMode = teachingMode,
                                    availabilitySummary = availability,
                                    subjects = selectedSubjects,
                                    avatarBytes = avBytes,
                                    avatarName = avName,
                                    avatarMime = avMime,
                                    verificationDocBytes = docBytes,
                                    verificationDocName = docName,
                                    verificationDocMime = docMime
                                )
                            }
                            AuthMode.FORGOT_PASSWORD -> vm.sendPasswordReset(email)
                        }
                    },
                    enabled = !vm.isActionLoading && email.isNotBlank() && (mode == AuthMode.FORGOT_PASSWORD || password.length >= 8),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(52.dp),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    if (vm.isActionLoading) {
                        CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
                    } else {
                        Text(
                            when (mode) {
                                AuthMode.LOGIN -> "Sign In"
                                AuthMode.STUDENT_REGISTER -> "Register Student"
                                AuthMode.TEACHER_REGISTER -> "Submit Teacher Application"
                                AuthMode.FORGOT_PASSWORD -> "Send Reset Email"
                            },
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    TextButton(onClick = {
                        mode = if (mode == AuthMode.FORGOT_PASSWORD) AuthMode.LOGIN else AuthMode.FORGOT_PASSWORD
                    }) {
                        Text(if (mode == AuthMode.FORGOT_PASSWORD) "Back to Sign In" else "Forgot Password?")
                    }
                    TextButton(onClick = vm::reopenOnboarding) {
                        Text("Onboarding Tour")
                    }
                }
                HorizontalDivider()
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly
                ) {
                    TextButton(onClick = { legalDialogTab = 0 }) { Text("Help Centre") }
                    TextButton(onClick = { legalDialogTab = 1 }) { Text("Privacy") }
                    TextButton(onClick = { legalDialogTab = 2 }) { Text("Terms") }
                    TextButton(onClick = { legalDialogTab = 3 }) { Text("Cancel Policy") }
                }
            }
        }
    }

    legalDialogTab?.let { tab ->
        LegalAndHelpDialog(initialTab = tab, onDismiss = { legalDialogTab = null })
    }
}
