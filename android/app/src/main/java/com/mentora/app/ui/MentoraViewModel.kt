package com.mentora.app.ui

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.mentora.app.data.local.SessionManager
import com.mentora.app.data.model.*
import com.mentora.app.data.remote.FirebaseRealtimeManager
import com.mentora.app.data.remote.FirebaseRepository
import com.mentora.app.network.NetworkConnectivityMonitor
import com.mentora.app.notifications.NotificationHelper
import kotlinx.coroutines.launch

data class BookingSuccessOutcome(
    val bookingRef: String,
    val receiptNumber: String,
    val provider: String
)

data class BookingCancelledOutcome(
    val bookingRef: String,
    val policy: String?,
    val refundAmount: Double
)

data class PaymentFailedOutcome(
    val bookingId: String,
    val provider: String,
    val method: String,
    val errorReason: String
)

class MentoraViewModel(
    private val api: FirebaseRepository,
    private val sessionManager: SessionManager
) : ViewModel() {

    var isLoading by mutableStateOf(false)
    var isActionLoading by mutableStateOf(false)
    var errorMessage by mutableStateOf<String?>(null)
    var successMessage by mutableStateOf<String?>(null)
    var darkModeOverride by mutableStateOf(sessionManager.getDarkModeOverride())
    var onboardingCompleted by mutableStateOf(sessionManager.isOnboardingComplete())
    var isNetworkConnected by mutableStateOf(true)
    var suspendedAccountEmail by mutableStateOf<String?>(null)
    var latestBookingSuccess by mutableStateOf<BookingSuccessOutcome?>(null)
    var latestBookingCancelled by mutableStateOf<BookingCancelledOutcome?>(null)
    var latestPaymentFailed by mutableStateOf<PaymentFailedOutcome?>(null)

    var currentProfile by mutableStateOf<UserProfile?>(null)
    var myTeacherProfile by mutableStateOf<TeacherProfileDto?>(null)
    var teachers by mutableStateOf<List<TeacherProfileDto>>(emptyList())
    var subjects by mutableStateOf<List<SubjectDto>>(emptyList())
    var teacherSubjects by mutableStateOf<List<TeacherSubjectDto>>(emptyList())
    var teacherAvailability by mutableStateOf<List<AvailabilitySlotDto>>(emptyList())
    var selectedTeacherBusySlots by mutableStateOf<List<BusySlotDto>>(emptyList())
    var favoriteTeacherIds by mutableStateOf<Set<String>>(emptySet())
    var bookings by mutableStateOf<List<BookingDto>>(emptyList())
    var classes by mutableStateOf<List<OnlineClassDto>>(emptyList())
    var conversations by mutableStateOf<List<ConversationDto>>(emptyList())
    var messages by mutableStateOf<List<MessageDto>>(emptyList())
    var activeConversationId by mutableStateOf<String?>(null)
    var unreadCountsByConv by mutableStateOf<Map<String, Int>>(emptyMap())
    var signedAttachmentUrls by mutableStateOf<Map<String, String>>(emptyMap())
    var materials by mutableStateOf<List<LearningMaterialDto>>(emptyList())
    var assignments by mutableStateOf<List<AssignmentDto>>(emptyList())
    var reviews by mutableStateOf<List<ReviewDto>>(emptyList())
    var payments by mutableStateOf<List<PaymentDto>>(emptyList())
    var refunds by mutableStateOf<List<RefundDto>>(emptyList())
    var payouts by mutableStateOf<List<PayoutDto>>(emptyList())
    var subscriptionPlans by mutableStateOf<List<SubscriptionPlanDto>>(emptyList())
    var activeSubscriptionSlug by mutableStateOf("free")
    var notifications by mutableStateOf<List<NotificationDto>>(emptyList())
    var complaints by mutableStateOf<List<ComplaintDto>>(emptyList())
    var qualifications by mutableStateOf<List<QualificationDto>>(emptyList())

    // Admin lists
    var adminUsers by mutableStateOf<List<UserProfile>>(emptyList())
    var adminTeachers by mutableStateOf<List<TeacherProfileDto>>(emptyList())
    var auditLogs by mutableStateOf<List<AuditLogDto>>(emptyList())

    // MENTORA AI state
    var aiMessages by mutableStateOf<List<AiChatMessageDto>>(emptyList())
    var aiStudyPlans by mutableStateOf<List<AiStudyPlanDto>>(emptyList())
    var aiObjectives by mutableStateOf<List<AiLearningObjectiveDto>>(emptyList())

    private var realtimeManager: FirebaseRealtimeManager? = null
    private var networkMonitor: NetworkConnectivityMonitor? = null
    private var appContextRef: Context? = null

    fun attachAppContext(context: Context) {
        appContextRef = context.applicationContext
        if (realtimeManager == null) {
            realtimeManager = FirebaseRealtimeManager(context.applicationContext)
        }
        if (networkMonitor == null) {
            networkMonitor = NetworkConnectivityMonitor(context.applicationContext) { connected ->
                isNetworkConnected = connected
            }.also { it.start() }
        }
        NotificationHelper.ensureChannel(context.applicationContext)
        currentProfile?.let { connectRealtimeForUser(it.id) }
    }

    fun recheckConnectivity() {
        isNetworkConnected = networkMonitor?.isCurrentlyConnected() ?: true
    }

    fun completeOnboarding() {
        onboardingCompleted = true
        sessionManager.setOnboardingComplete(true)
    }

    fun reopenOnboarding() {
        onboardingCompleted = false
    }

    fun dismissSuspendedScreen() {
        suspendedAccountEmail = null
        errorMessage = null
    }

    fun dismissOutcomes() {
        latestBookingSuccess = null
        latestBookingCancelled = null
        latestPaymentFailed = null
    }

    private fun connectRealtimeForUser(userId: String) {
        val ctx = appContextRef ?: return
        val manager = realtimeManager ?: FirebaseRealtimeManager(ctx).also { realtimeManager = it }
        manager.connect(
            userId = userId,
            onNotification = { title, body, _ ->
                NotificationHelper.showLocalNotification(ctx, title, body, (System.currentTimeMillis() % 100000).toInt())
                viewModelScope.launch {
                    runCatching { notifications = api.getNotifications(userId) }
                }
            },
            onMessageEvent = { convId ->
                viewModelScope.launch {
                    val p = currentProfile ?: return@launch
                    if (activeConversationId == convId) {
                        loadMessages(convId)
                    } else {
                        runCatching {
                            conversations = api.getConversations(p.id, p.role)
                            unreadCountsByConv = api.getUnreadMessageCounts(p.id, p.role)
                        }
                    }
                }
            },
            onClassChanged = {
                val uid = currentProfile?.id ?: return@connect
                val r = currentProfile?.role ?: return@connect
                viewModelScope.launch {
                    runCatching { classes = api.getClasses(uid, r) }
                }
            }
        )
    }

    override fun onCleared() {
        realtimeManager?.disconnect()
        networkMonitor?.stop()
        super.onCleared()
    }

    val isFirebaseConfigured: Boolean
        get() = api.isConfigured

    init {
        restoreSession()
    }

    fun toggleDarkMode(dark: Boolean?) {
        darkModeOverride = dark
        sessionManager.setDarkMode(dark)
    }

    fun clearBanners() {
        errorMessage = null
        successMessage = null
    }

    fun restoreSession() {
        val uid = api.currentUserId()
        if (uid.isNullOrBlank() || !api.isConfigured) return
        viewModelScope.launch {
            isLoading = true
            runCatching {
                val token = api.currentAccessToken(false)
                if (token.isNullOrBlank()) throw IllegalStateException("Session expired")
                val profile = api.getMyProfile(uid)
                if (profile.status == "suspended") {
                    api.signOut()
                    suspendedAccountEmail = profile.email
                    throw IllegalStateException("This account is suspended.")
                }
                currentProfile = profile
                loadRoleWorkspace(profile)
            }.onFailure {
                sessionManager.clearSession()
                currentProfile = null
            }
            isLoading = false
        }
    }

    fun signIn(email: String, password: String) {
        if (!api.isConfigured) {
            errorMessage = "Add android/app/google-services.json (project mentora-883e8) or configure MENTORA_FIREBASE_API_KEY in android/gradle.properties."
            return
        }
        viewModelScope.launch {
            isActionLoading = true
            errorMessage = null
            runCatching {
                val uid = api.signIn(email, password)
                val profile = api.getMyProfile(uid)
                if (profile.status == "suspended") {
                    api.signOut()
                    suspendedAccountEmail = profile.email
                    throw IllegalStateException("This account is suspended.")
                }
                currentProfile = profile
                loadRoleWorkspace(profile)
                successMessage = "Signed in as ${profile.fullName.ifBlank { profile.email }}"
            }.onFailure {
                errorMessage = it.message ?: "Sign in failed"
            }
            isActionLoading = false
        }
    }

    fun signUpStudent(
        email: String,
        password: String,
        fullName: String,
        phone: String,
        school: String,
        course: String,
        gradeLevel: String,
        academicYear: String,
        preferredSubjects: List<String>,
        avatarBytes: ByteArray? = null,
        avatarName: String? = null,
        avatarMime: String = "image/jpeg"
    ) {
        if (!api.isConfigured) {
            errorMessage = "Add android/app/google-services.json (project mentora-883e8) or configure MENTORA_FIREBASE_API_KEY in android/gradle.properties."
            return
        }
        viewModelScope.launch {
            isActionLoading = true
            errorMessage = null
            runCatching {
                api.signUp(
                    email = email,
                    password = password,
                    fullName = fullName,
                    phone = phone,
                    role = "student",
                    school = school,
                    course = course,
                    gradeLevel = gradeLevel,
                    academicYear = academicYear,
                    subjects = preferredSubjects,
                    avatarBytes = avatarBytes,
                    avatarName = avatarName,
                    avatarMime = avatarMime
                )
                successMessage = "Student account created! Check your email to verify, then sign in."
            }.onFailure {
                errorMessage = it.message ?: "Registration failed"
            }
            isActionLoading = false
        }
    }

    fun signUpTeacher(
        email: String,
        password: String,
        fullName: String,
        phone: String,
        qualification: String,
        yearsExperience: Int,
        bio: String,
        languages: List<String>,
        hourlyRate: Double,
        teachingMode: String,
        availabilitySummary: String,
        subjects: List<String>,
        avatarBytes: ByteArray? = null,
        avatarName: String? = null,
        avatarMime: String = "image/jpeg",
        verificationDocBytes: ByteArray? = null,
        verificationDocName: String? = null,
        verificationDocMime: String = "application/pdf"
    ) {
        if (!api.isConfigured) {
            errorMessage = "Add android/app/google-services.json (project mentora-883e8) or configure MENTORA_FIREBASE_API_KEY in android/gradle.properties."
            return
        }
        viewModelScope.launch {
            isActionLoading = true
            errorMessage = null
            runCatching {
                api.signUp(
                    email = email,
                    password = password,
                    fullName = fullName,
                    phone = phone,
                    role = "teacher",
                    qualification = qualification,
                    yearsExperience = yearsExperience,
                    bio = bio,
                    languages = languages,
                    hourlyRate = hourlyRate,
                    teachingMode = teachingMode,
                    availabilitySummary = availabilitySummary,
                    subjects = subjects,
                    avatarBytes = avatarBytes,
                    avatarName = avatarName,
                    avatarMime = avatarMime,
                    verificationDocBytes = verificationDocBytes,
                    verificationDocName = verificationDocName,
                    verificationDocMime = verificationDocMime
                )
                successMessage = "Teacher application submitted! Status is Pending Verification until Admin approval."
            }.onFailure {
                errorMessage = it.message ?: "Registration failed"
            }
            isActionLoading = false
        }
    }

    fun resubmitTeacherVerification(headline: String, bio: String, qualification: String) {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.resubmitTeacherVerification(headline, bio, qualification)
                refreshWorkspace()
                successMessage = "Profile resubmitted for admin verification."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun sendPasswordReset(email: String) {
        viewModelScope.launch {
            isActionLoading = true
            errorMessage = null
            runCatching {
                api.sendPasswordReset(email)
                successMessage = "Password reset link sent to $email."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun signOut() {
        realtimeManager?.disconnect()
        activeConversationId = null
        viewModelScope.launch {
            runCatching { api.signOut() }
            currentProfile = null
            bookings = emptyList()
            classes = emptyList()
            conversations = emptyList()
            messages = emptyList()
            notifications = emptyList()
            unreadCountsByConv = emptyMap()
            successMessage = "Signed out securely."
        }
    }

    fun refreshWorkspace() {
        val profile = currentProfile ?: return
        viewModelScope.launch {
            isLoading = true
            runCatching { loadRoleWorkspace(profile) }
                .onFailure { errorMessage = it.message }
            isLoading = false
        }
    }

    private suspend fun loadRoleWorkspace(profile: UserProfile) {
        subjects = api.getSubjects()
        teachers = api.getApprovedTeachers()
        bookings = api.getBookings(profile.id, profile.role)
        classes = api.getClasses(profile.id, profile.role)
        conversations = api.getConversations(profile.id, profile.role)
        unreadCountsByConv = runCatching { api.getUnreadMessageCounts(profile.id, profile.role) }.getOrDefault(emptyMap())
        materials = api.getMaterials()
        assignments = api.getAssignments(profile.id, profile.role)
        payments = api.getPayments(profile.id, profile.role)
        refunds = runCatching { api.getRefunds(profile.id, profile.role) }.getOrDefault(emptyList())
        payouts = runCatching { api.getPayouts(profile.id, profile.role) }.getOrDefault(emptyList())
        subscriptionPlans = runCatching { api.getSubscriptionPlans() }.getOrDefault(emptyList())
        notifications = api.getNotifications(profile.id)
        complaints = api.getComplaints(profile.id, profile.role)
        reviews = api.getReviews(includeHidden = profile.role == UserRole.ADMIN)
        connectRealtimeForUser(profile.id)

        if (profile.role == UserRole.TEACHER) {
            myTeacherProfile = api.getTeacherProfile(profile.id)
            teacherSubjects = api.getTeacherSubjects(profile.id)
            teacherAvailability = api.getAvailability(profile.id)
            qualifications = api.getQualifications(profile.id)
            favoriteTeacherIds = emptySet()
        } else if (profile.role == UserRole.ADMIN) {
            myTeacherProfile = null
            adminUsers = api.getAllUsers()
            adminTeachers = api.getPendingTeachers()
            auditLogs = api.getAuditLogs()
            favoriteTeacherIds = emptySet()
        } else {
            myTeacherProfile = null
            favoriteTeacherIds = runCatching { api.getFavoriteTeacherIds(profile.id) }.getOrDefault(emptySet())
            aiMessages = runCatching { api.getAiChatMessages(profile.id) }.getOrDefault(emptyList())
            aiStudyPlans = runCatching { api.getAiStudyPlans(profile.id) }.getOrDefault(emptyList())
            aiObjectives = runCatching { api.getAiObjectives(profile.id) }.getOrDefault(emptyList())
        }
    }

    fun filterTeachers(
        query: String,
        maxRate: Double?,
        minRating: Double?,
        minRate: Double? = null,
        minExperience: Int = 0,
        qualification: String = "",
        teachingMode: String = "all",
        sortBy: String = "rating"
    ) {
        viewModelScope.launch {
            isLoading = true
            runCatching {
                teachers = api.getApprovedTeachers(
                    search = query,
                    maxRate = maxRate,
                    minRating = minRating,
                    minRate = minRate,
                    minExperience = minExperience,
                    qualification = qualification,
                    teachingMode = teachingMode,
                    sortBy = sortBy
                )
            }.onFailure { errorMessage = it.message }
            isLoading = false
        }
    }

    fun toggleFavorite(teacherId: String) {
        val uid = currentProfile?.id ?: return
        val currentlyFav = favoriteTeacherIds.contains(teacherId)
        viewModelScope.launch {
            runCatching {
                api.setFavoriteTeacher(uid, teacherId, !currentlyFav)
                favoriteTeacherIds = if (currentlyFav) {
                    favoriteTeacherIds - teacherId
                } else {
                    favoriteTeacherIds + teacherId
                }
            }.onFailure { errorMessage = it.message }
        }
    }

    fun loadTeacherDetail(teacherId: String) {
        viewModelScope.launch {
            runCatching {
                teacherSubjects = api.getTeacherSubjects(teacherId)
                teacherAvailability = api.getAvailability(teacherId)
                selectedTeacherBusySlots = runCatching { api.getTeacherBusySlots(teacherId) }.getOrDefault(emptyList())
                reviews = api.getReviews(teacherId)
            }.onFailure { errorMessage = it.message }
        }
    }

    fun bookAndPaySession(
        teacherId: String,
        subjectId: String,
        startAtIso: String,
        durationMinutes: Int,
        notes: String,
        provider: String = "razorpay",
        paymentMethod: String = "upi",
        onDone: () -> Unit
    ) {
        viewModelScope.launch {
            isActionLoading = true
            errorMessage = null
            runCatching {
                val created = api.createBooking(teacherId, subjectId, startAtIso, durationMinutes, notes)
                val bookingObj = created["booking"] as? kotlinx.serialization.json.JsonObject
                val bookingId = bookingObj?.get("id")?.toString()?.trim('"')
                    ?: throw IllegalStateException("Booking ID missing")
                val bookingRef = bookingObj["booking_ref"]?.toString()?.trim('"') ?: bookingId.take(8)
                val chosenMethod = if (provider == "stripe") "card" else paymentMethod

                try {
                    val payResult = api.payBooking(
                        bookingId = bookingId,
                        provider = provider,
                        paymentMethod = chosenMethod,
                        idempotencyKey = "android_${bookingId}_${System.currentTimeMillis()}"
                    )
                    refreshWorkspace()
                    val receipt = payResult.receiptNumber ?: "Confirmed"
                    latestBookingSuccess = BookingSuccessOutcome(bookingRef, receipt, provider)
                    successMessage = "Session booked ($bookingRef) via ${provider.uppercase()} ($receipt)!"
                    onDone()
                } catch (payErr: Throwable) {
                    refreshWorkspace()
                    latestPaymentFailed = PaymentFailedOutcome(
                        bookingId = bookingId,
                        provider = provider,
                        method = chosenMethod,
                        errorReason = payErr.message ?: "Payment authorization failed"
                    )
                    onDone()
                }
            }.onFailure {
                errorMessage = it.message ?: "Booking failed"
            }
            isActionLoading = false
        }
    }

    fun retryPayment(bookingId: String, provider: String = "razorpay", method: String = "upi") {
        viewModelScope.launch {
            isActionLoading = true
            errorMessage = null
            runCatching {
                val payResult = api.payBooking(
                    bookingId = bookingId,
                    provider = provider,
                    paymentMethod = method,
                    idempotencyKey = "android_retry_${bookingId}_${System.currentTimeMillis()}"
                )
                refreshWorkspace()
                val receipt = payResult.receiptNumber ?: "Verified"
                val bkRef = bookings.firstOrNull { it.id == bookingId }?.bookingRef ?: bookingId.take(8)
                latestBookingSuccess = BookingSuccessOutcome(bkRef, receipt, provider)
                successMessage = "Payment confirmed ($receipt)!"
            }.onFailure {
                latestPaymentFailed = PaymentFailedOutcome(
                    bookingId = bookingId,
                    provider = provider,
                    method = method,
                    errorReason = it.message ?: "Payment retry declined"
                )
                errorMessage = it.message ?: "Payment retry failed"
            }
            isActionLoading = false
        }
    }

    fun subscribeToPlan(planSlug: String) {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.subscribeUserPlan(planSlug, if (planSlug == "free") "free" else "razorpay", "INR")
                activeSubscriptionSlug = planSlug
                successMessage = "Subscribed to MENTORA ${planSlug.uppercase()}!"
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun respondBooking(bookingId: String, action: String, notes: String = "") {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.respondBooking(bookingId, action, notes)
                refreshWorkspace()
                successMessage = if (action == "confirm") "Booking confirmed & classroom ready." else "Booking declined."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun cancelBooking(bookingId: String, reason: String) {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                val cancelled = api.cancelBooking(bookingId, reason)
                refreshWorkspace()
                latestBookingCancelled = BookingCancelledOutcome(
                    bookingRef = cancelled.bookingRef.ifBlank { bookingId.take(8) },
                    policy = cancelled.cancellationPolicyApplied,
                    refundAmount = cancelled.refundAmount
                )
                successMessage = "Booking cancelled."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun rescheduleBooking(bookingId: String, newStartIso: String) {
        val durationMin = bookings.firstOrNull { it.id == bookingId }?.durationMinutes ?: 60
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.rescheduleBooking(bookingId, newStartIso, durationMin)
                refreshWorkspace()
                successMessage = "Reschedule request sent to teacher."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun markNoShow(bookingId: String) {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.markBookingNoShow(bookingId, "Marked as no-show by teacher")
                refreshWorkspace()
                successMessage = "Session marked as No-show."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun loadMessages(conversationId: String) {
        activeConversationId = conversationId
        realtimeManager?.observeConversationMessages(conversationId) { convId ->
            if (activeConversationId == convId) {
                loadMessages(convId)
            }
        }
        val uid = currentProfile?.id
        viewModelScope.launch {
            runCatching {
                val list = api.getMessages(conversationId)
                messages = list
                if (uid != null && list.any { it.senderId != uid && !it.isRead }) {
                    runCatching { api.markMessagesRead(conversationId, uid) }
                }
                unreadCountsByConv = unreadCountsByConv - conversationId
                list.filter { !it.attachmentPath.isNullOrBlank() && !signedAttachmentUrls.containsKey(it.attachmentPath) }
                    .forEach { msg ->
                        val path = msg.attachmentPath ?: return@forEach
                        val url = runCatching { api.getSignedStorageUrl("chat-attachments", path) }.getOrNull()
                        if (url != null) signedAttachmentUrls = signedAttachmentUrls + (path to url)
                    }
            }.onFailure { errorMessage = it.message }
        }
    }

    fun clearActiveConversation() {
        activeConversationId = null
        realtimeManager?.observeConversationMessages(null) {}
    }

    fun sendChatMessage(conversationId: String, text: String, attachmentBytes: ByteArray? = null, attachmentName: String? = null, mimeType: String = "application/octet-stream") {
        val profile = currentProfile ?: return
        val uid = profile.id
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                var uploadedPath: String? = null
                if (attachmentBytes != null && attachmentName != null) {
                    val path = "$conversationId/${System.currentTimeMillis()}_$attachmentName"
                    uploadedPath = api.uploadToStorage("chat-attachments", path, attachmentBytes, mimeType)
                }
                val msgType = when {
                    uploadedPath != null && mimeType.startsWith("image/") -> "image"
                    uploadedPath != null -> "file"
                    else -> "text"
                }
                api.sendMessage(conversationId, uid, text, uploadedPath, attachmentName, msgType)
                loadMessages(conversationId)
                conversations = api.getConversations(profile.id, profile.role)
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun addAvailability(
        dayOfWeek: Int?,
        startTime: String,
        endTime: String,
        duration: Int,
        specificDate: String? = null,
        isBlocked: Boolean = false
    ) {
        val uid = currentProfile?.id ?: return
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.addAvailabilitySlot(uid, dayOfWeek, startTime, endTime, duration, specificDate, isBlocked)
                teacherAvailability = api.getAvailability(uid)
                successMessage = if (isBlocked) "Blocked exception added." else "Availability slot saved."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun addTeacherSubject(subjectId: String, rate: Double, level: String) {
        val uid = currentProfile?.id ?: return
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.addTeacherSubject(uid, subjectId, rate, level)
                teacherSubjects = api.getTeacherSubjects(uid)
                successMessage = "Subject added to your profile."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun uploadQualification(title: String, institution: String, field: String, year: Int, bytes: ByteArray?, fileName: String?) {
        val uid = currentProfile?.id ?: return
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                var path: String? = null
                if (bytes != null && fileName != null) {
                    path = api.uploadToStorage("teacher-documents", "$uid/${System.currentTimeMillis()}_$fileName", bytes, "application/pdf")
                }
                api.submitQualification(uid, title, institution, field, year, path)
                qualifications = api.getQualifications(uid)
                successMessage = "Qualification submitted for verification."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun uploadMaterial(subjectId: String, title: String, desc: String, bytes: ByteArray, fileName: String, mimeType: String) {
        val uid = currentProfile?.id ?: return
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                val path = api.uploadToStorage("learning-materials", "$uid/${System.currentTimeMillis()}_$fileName", bytes, mimeType)
                api.createMaterial(uid, subjectId, title, desc, path, fileName)
                materials = api.getMaterials()
                successMessage = "Learning material uploaded."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun createAssignment(subjectId: String, title: String, instructions: String, dueAtIso: String, maxScore: Int) {
        val profile = currentProfile ?: return
        val uid = profile.id
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.createAssignment(uid, subjectId, title, instructions, dueAtIso, maxScore)
                assignments = api.getAssignments(uid, profile.role)
                successMessage = "Assignment published."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun startLiveClass(classId: String, onReadyUrl: (String) -> Unit) {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                val updated = api.startLiveClass(classId)
                refreshWorkspace()
                successMessage = "Live class started & student notified."
                onReadyUrl(updated.meetingUrl)
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun completeClass(classId: String, summary: String, attendanceStatus: String) {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.completeClass(classId, summary, attendanceStatus)
                refreshWorkspace()
                successMessage = "Class completed & attendance recorded."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun submitReview(bookingId: String, teacherId: String, rating: Int, comment: String) {
        val profile = currentProfile ?: return
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.submitReview(bookingId, rating, comment)
                reviews = api.getReviews(includeHidden = profile.role == UserRole.ADMIN)
                successMessage = "Review submitted!"
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun markNotificationRead(id: String) {
        viewModelScope.launch {
            runCatching {
                api.markNotificationRead(id)
                notifications = notifications.map { if (it.id == id) it.copy(isRead = true) else it }
            }
        }
    }

    fun createComplaint(category: String, subject: String, description: String) {
        val profile = currentProfile ?: return
        val uid = profile.id
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.createComplaint(uid, category, subject, description)
                complaints = api.getComplaints(uid, profile.role)
                successMessage = "Support ticket submitted."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun verifyTeacherAdmin(
        teacherId: String,
        decision: String,
        reason: String? = null,
        requestedDocs: List<String> = emptyList()
    ) {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.verifyTeacherDecision(teacherId, decision, reason, requestedDocs)
                refreshWorkspace()
                successMessage = when (decision) {
                    "approved" -> "Teacher approved and verified."
                    "documents_requested" -> "Additional documents requested from educator."
                    else -> "Teacher application rejected with feedback."
                }
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun updateUserStatusAdmin(userId: String, newStatus: String, reason: String? = null) {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.updateUserStatusAdmin(userId, newStatus, reason)
                refreshWorkspace()
                successMessage = "User account status updated to $newStatus."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun toggleSubjectArchiveAdmin(subjectId: String, makeActive: Boolean) {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.archiveSubject(subjectId, makeActive)
                subjects = api.getSubjects()
                successMessage = if (makeActive) "Subject restored." else "Subject archived."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun moderateReviewAdmin(reviewId: String, hide: Boolean) {
        val profile = currentProfile ?: return
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.moderateReviewAdmin(reviewId, hide)
                reviews = api.getReviews(includeHidden = profile.role == UserRole.ADMIN)
                successMessage = if (hide) "Review hidden from public view." else "Review restored."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun publishAnnouncementAdmin(title: String, body: String, targetRole: String = "all") {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.publishAnnouncementAdmin(title, body, targetRole)
                successMessage = "Platform announcement broadcast!"
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun createSubjectAdmin(name: String, category: String, description: String) {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.createSubject(name, category, description)
                subjects = api.getSubjects()
                successMessage = "Subject created."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun resolveComplaintAdmin(complaintId: String, notes: String) {
        val profile = currentProfile ?: return
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.resolveComplaint(complaintId, "resolved", notes)
                complaints = api.getComplaints(profile.id, profile.role)
                successMessage = "Complaint marked resolved."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun processRefundAdmin(refundId: String, approve: Boolean) {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                api.processRefundAdmin(refundId, approve)
                refreshWorkspace()
                successMessage = if (approve) "Refund approved & ledger updated." else "Refund declined."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun createTeacherPayoutAdmin(
        teacherId: String,
        @Suppress("UNUSED_PARAMETER") amount: Double,
        @Suppress("UNUSED_PARAMETER") periodStart: String,
        @Suppress("UNUSED_PARAMETER") periodEnd: String,
        referenceCode: String? = null
    ) {
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                val payout = api.createTeacherPayoutAdmin(teacherId, referenceCode)
                refreshWorkspace()
                successMessage = "Payout of $${"%.2f".format(payout.amount)} disbursed!"
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    // -----------------------------------------------------------------------
    // MENTORA AI Student Assistant Actions
    // -----------------------------------------------------------------------
    fun askAiAssistant(prompt: String, intent: String = "general") {
        val uid = currentProfile?.id ?: return
        if (prompt.isBlank()) return
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                val added = api.sendAiPrompt(uid, prompt.trim(), intent)
                aiMessages = aiMessages + added
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun toggleSaveAiMessage(messageId: String, isSaved: Boolean) {
        viewModelScope.launch {
            runCatching {
                val updated = api.toggleAiMessageSaved(messageId, isSaved)
                aiMessages = aiMessages.map { if (it.id == messageId) updated else it }
            }.onFailure { errorMessage = it.message }
        }
    }

    fun clearUnsavedAiMessages() {
        val uid = currentProfile?.id ?: return
        viewModelScope.launch {
            runCatching {
                api.clearUnsavedAiChat(uid)
                aiMessages = aiMessages.filter { it.isSaved }
                successMessage = "Cleared unsaved AI chat history."
            }.onFailure { errorMessage = it.message }
        }
    }

    fun generateAiStudyPlan(subject: String, level: String, objective: String, targetDate: String, hoursPerWeek: Int) {
        val uid = currentProfile?.id ?: return
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                val hrs = hoursPerWeek.coerceIn(1, 60)
                val milestones = listOf(
                    AiStudyMilestoneDto(
                        id = "ms-1",
                        weekLabel = "Week 1 ($hrs hrs/wk)",
                        title = "Core Foundations in $subject",
                        description = "Build diagnostic mastery for $level level.",
                        tasks = listOf("Review key terminology", "Complete 8–10 warm-up exercises"),
                        completed = false
                    ),
                    AiStudyMilestoneDto(
                        id = "ms-2",
                        weekLabel = "Week 2 ($hrs hrs/wk)",
                        title = "Applied Practice: $objective",
                        description = "Target readiness by $targetDate.",
                        tasks = listOf("Attempt timed drills", "Discuss tricky steps with verified teacher"),
                        completed = false
                    )
                )
                val created = api.insertAiStudyPlan(uid, subject, level, objective, targetDate, hrs, milestones)
                aiStudyPlans = listOf(created) + aiStudyPlans
                successMessage = "Generated & saved personalized AI study plan."
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun toggleAiPlanMilestone(planId: String, milestoneId: String, completed: Boolean) {
        val plan = aiStudyPlans.firstOrNull { it.id == planId } ?: return
        viewModelScope.launch {
            runCatching {
                val next = plan.planItems.map { if (it.id == milestoneId) it.copy(completed = completed) else it }
                val updated = api.updateAiPlanMilestones(planId, next)
                aiStudyPlans = aiStudyPlans.map { if (it.id == planId) updated else it }
            }.onFailure { errorMessage = it.message }
        }
    }

    fun generatePostClassRevision(classId: String?, classTitle: String) {
        val uid = currentProfile?.id ?: return
        viewModelScope.launch {
            isActionLoading = true
            runCatching {
                val titles = listOf(
                    "Review verified teacher notes for $classTitle",
                    "Complete 3 self-study revision questions on $classTitle"
                )
                val created = api.insertAiObjectives(uid, classId, titles, "teacher_notes")
                aiObjectives = created + aiObjectives
                successMessage = "Generated post-class revision checklist!"
            }.onFailure { errorMessage = it.message }
            isActionLoading = false
        }
    }

    fun toggleAiObjective(objectiveId: String, completed: Boolean) {
        viewModelScope.launch {
            runCatching {
                val updated = api.toggleAiObjective(objectiveId, completed)
                aiObjectives = aiObjectives.map { if (it.id == objectiveId) updated else it }
            }.onFailure { errorMessage = it.message }
        }
    }
}
