package com.mentora.app.data.remote

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.Timestamp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldPath
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.storage.FirebaseStorage
import com.google.firebase.storage.StorageMetadata
import com.mentora.app.BuildConfig
import com.mentora.app.data.local.SessionManager
import com.mentora.app.data.model.*
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.*
import io.ktor.client.request.forms.MultiPartFormDataContent
import io.ktor.client.request.forms.formData
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.*
import io.ktor.serialization.kotlinx.json.json
import kotlinx.coroutines.tasks.await
import kotlinx.serialization.json.*
import java.time.Instant

class FirebaseRepository(
    private val context: Context,
    private val sessionManager: SessionManager
) {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        encodeDefaults = true
    }

    private val client = HttpClient(OkHttp) {
        install(ContentNegotiation) {
            json(json)
        }
    }

    val isConfigured: Boolean
        get() = FirebaseApp.getApps(context).isNotEmpty()

    private fun requireAuth(): FirebaseAuth {
        check(isConfigured) {
            "Firebase is not configured. Place android/app/google-services.json (project mentora-883e8) or set MENTORA_FIREBASE_API_KEY and MENTORA_FIREBASE_APP_ID in android/gradle.properties."
        }
        return FirebaseAuth.getInstance()
    }

    private fun requireDb(): FirebaseFirestore {
        check(isConfigured) { "Firebase is not configured for Cloud Firestore." }
        return FirebaseFirestore.getInstance()
    }

    private fun requireStorage(): FirebaseStorage {
        check(isConfigured) { "Firebase is not configured for Cloud Storage." }
        return FirebaseStorage.getInstance()
    }

    private fun webApiUrl(path: String): String {
        val base = BuildConfig.WEB_BASE_URL.trimEnd('/')
        val cleanPath = if (path.startsWith("/")) path else "/$path"
        return "$base$cleanPath"
    }

    suspend fun currentAccessToken(forceRefresh: Boolean = false): String? {
        if (!isConfigured) return null
        val user = FirebaseAuth.getInstance().currentUser ?: return sessionManager.getAccessToken()
        val token = runCatching { user.getIdToken(forceRefresh).await().token }.getOrNull()
        if (!token.isNullOrBlank()) {
            sessionManager.saveSession(token, sessionManager.getRefreshToken() ?: "", user.uid)
            return token
        }
        return sessionManager.getAccessToken()
    }

    fun currentUserId(): String? {
        if (isConfigured) {
            FirebaseAuth.getInstance().currentUser?.uid?.let { return it }
        }
        return sessionManager.getUserId()
    }

    private suspend fun HttpRequestBuilder.withFirebaseBearer() {
        val token = currentAccessToken(forceRefresh = false)
            ?: throw IllegalStateException("Authentication session missing. Please sign in again.")
        header(HttpHeaders.Authorization, "Bearer $token")
        contentType(ContentType.Application.Json)
    }

    private suspend fun parseJsonObjectOrThrow(response: HttpResponse): JsonObject {
        val text = response.bodyAsText()
        if (!response.status.isSuccess()) {
            val msg = runCatching {
                val obj = json.parseToJsonElement(text).jsonObject
                obj["error"]?.jsonPrimitive?.contentOrNull
                    ?: obj["message"]?.jsonPrimitive?.contentOrNull
                    ?: text
            }.getOrElse { text }
            throw IllegalStateException(msg.ifBlank { "Request failed (${response.status.value})" })
        }
        return runCatching { json.parseToJsonElement(text).jsonObject }.getOrElse { buildJsonObject {} }
    }

    // -------------------------------------------------------------------------
    // Authentication & Push Token Registration
    // -------------------------------------------------------------------------
    suspend fun signIn(email: String, password: String): String {
        val auth = requireAuth()
        val res = auth.signInWithEmailAndPassword(email.trim().lowercase(), password).await()
        val user = res.user ?: throw IllegalStateException("Unable to authenticate with Firebase Auth.")
        val token = user.getIdToken(true).await().token
            ?: throw IllegalStateException("Unable to obtain Firebase ID token.")
        sessionManager.saveSession(token, "", user.uid)
        runCatching { registerCurrentPushToken() }
        return user.uid
    }

    suspend fun signUp(
        email: String,
        password: String,
        fullName: String,
        phone: String,
        role: String,
        school: String = "",
        course: String = "",
        gradeLevel: String = "",
        academicYear: String = "",
        qualification: String = "",
        yearsExperience: Int = 1,
        bio: String = "",
        languages: List<String> = listOf("English"),
        hourlyRate: Double = 35.0,
        teachingMode: String = "online",
        availabilitySummary: String = "Mon-Fri 09:00-17:00 UTC",
        subjects: List<String> = emptyList(),
        avatarBytes: ByteArray? = null,
        avatarName: String? = null,
        avatarMime: String = "image/jpeg",
        verificationDocBytes: ByteArray? = null,
        verificationDocName: String? = null,
        verificationDocMime: String = "application/pdf"
    ) {
        val cleanEmail = email.trim().lowercase()
        val response = if (avatarBytes != null || verificationDocBytes != null) {
            client.post(webApiUrl("/api/auth/register")) {
                setBody(
                    MultiPartFormDataContent(
                        formData {
                            append("role", role)
                            append("fullName", fullName.trim())
                            append("email", cleanEmail)
                            append("phone", phone.trim())
                            append("password", password)
                            append("schoolOrInstitution", school.trim())
                            append("course", course.trim())
                            append("gradeLevel", gradeLevel.trim())
                            append("academicYear", academicYear.trim())
                            append("preferredSubjects", subjects.joinToString(","))
                            append("subjects", subjects.joinToString(","))
                            append("qualification", qualification.trim())
                            append("yearsExperience", yearsExperience.toString())
                            append("bio", bio.trim())
                            append("languages", languages.joinToString(","))
                            append("hourlyRate", hourlyRate.toString())
                            append("teachingMode", teachingMode)
                            append("availabilitySummary", availabilitySummary.trim())
                            if (avatarBytes != null) {
                                append(
                                    "profileImage",
                                    avatarBytes,
                                    Headers.build {
                                        append(HttpHeaders.ContentType, avatarMime)
                                        append(HttpHeaders.ContentDisposition, "filename=\"${avatarName ?: "avatar.jpg"}\"")
                                    }
                                )
                            }
                            if (verificationDocBytes != null) {
                                append(
                                    "verificationDocument",
                                    verificationDocBytes,
                                    Headers.build {
                                        append(HttpHeaders.ContentType, verificationDocMime)
                                        append(HttpHeaders.ContentDisposition, "filename=\"${verificationDocName ?: "credential.pdf"}\"")
                                    }
                                )
                            }
                        }
                    )
                )
            }
        } else {
            client.post(webApiUrl("/api/auth/register")) {
                contentType(ContentType.Application.Json)
                setBody(
                    buildJsonObject {
                        put("role", role)
                        put("fullName", fullName.trim())
                        put("email", cleanEmail)
                        put("phone", phone.trim())
                        put("password", password)
                        put("schoolOrInstitution", school.trim())
                        put("course", course.trim())
                        put("gradeLevel", gradeLevel.trim())
                        put("academicYear", academicYear.trim())
                        putJsonArray("preferredSubjects") { subjects.forEach { add(it) } }
                        putJsonArray("subjects") { subjects.forEach { add(it) } }
                        put("qualification", qualification.trim())
                        put("yearsExperience", yearsExperience)
                        put("bio", bio.trim())
                        putJsonArray("languages") { languages.forEach { add(it) } }
                        put("hourlyRate", hourlyRate)
                        put("teachingMode", teachingMode)
                        put("availabilitySummary", availabilitySummary.trim())
                    }
                )
            }
        }
        parseJsonObjectOrThrow(response)

        // Dispatch Firebase email verification notification cleanly before returning to sign-in
        if (isConfigured) {
            runCatching {
                val auth = requireAuth()
                val res = auth.signInWithEmailAndPassword(cleanEmail, password).await()
                res.user?.sendEmailVerification()?.await()
                auth.signOut()
            }
        }
    }

    suspend fun resubmitTeacherVerification(headline: String, bio: String, qualification: String) {
        val response = client.post(webApiUrl("/api/teacher/resubmit")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("headline", headline.trim())
                    put("bio", bio.trim())
                    put("qualification", qualification.trim())
                    put("note", "Updated profile & credentials from Android app for re-verification.")
                }
            )
        }
        parseJsonObjectOrThrow(response)
    }

    suspend fun sendPasswordReset(email: String) {
        requireAuth().sendPasswordResetEmail(email.trim().lowercase()).await()
    }

    suspend fun signOut() {
        val token = sessionManager.getFcmToken()
        if (!token.isNullOrBlank()) {
            runCatching {
                client.delete(webApiUrl("/api/notifications/push-token")) {
                    withFirebaseBearer()
                    setBody(buildJsonObject { put("token", token) })
                }
            }
        }
        if (isConfigured) {
            runCatching { FirebaseAuth.getInstance().signOut() }
        }
        sessionManager.clearSession()
    }

    suspend fun registerCurrentPushToken() {
        if (!isConfigured) return
        val cached = sessionManager.getFcmToken()
        val fcmToken = cached ?: runCatching { FirebaseMessaging.getInstance().token.await() }.getOrNull()
        if (!fcmToken.isNullOrBlank()) {
            sessionManager.setFcmToken(fcmToken)
            registerPushToken("android", fcmToken, android.os.Build.MODEL ?: "Android Device")
        }
    }

    suspend fun registerPushToken(platform: String, token: String, deviceName: String) {
        val response = client.post(webApiUrl("/api/notifications/push-token")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("platform", platform)
                    put("token", token)
                    put("deviceName", deviceName)
                }
            )
        }
        parseJsonObjectOrThrow(response)
    }

    // -------------------------------------------------------------------------
    // Firestore Hydration Helpers
    // -------------------------------------------------------------------------
    private suspend fun fetchProfilesByIds(ids: Collection<String>): Map<String, UserProfile> {
        val db = requireDb()
        val unique = ids.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if (unique.isEmpty()) return emptyMap()
        val result = mutableMapOf<String, UserProfile>()
        for (chunk in unique.chunked(10)) {
            val snap = db.collection("profiles").whereIn(FieldPath.documentId(), chunk).get().await()
            snap.documents.forEach { d ->
                result[d.id] = d.toUserProfile()
            }
        }
        return result
    }

    private suspend fun fetchSubjectsByIds(ids: Collection<String>): Map<String, SubjectDto> {
        val db = requireDb()
        val unique = ids.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if (unique.isEmpty()) return emptyMap()
        val result = mutableMapOf<String, SubjectDto>()
        for (chunk in unique.chunked(10)) {
            val snap = db.collection("subjects").whereIn(FieldPath.documentId(), chunk).get().await()
            snap.documents.forEach { d ->
                result[d.id] = d.toSubjectDto()
            }
        }
        return result
    }

    // -------------------------------------------------------------------------
    // Profiles & Teacher Discovery
    // -------------------------------------------------------------------------
    suspend fun getMyProfile(userId: String): UserProfile {
        val db = requireDb()
        val snap = db.collection("profiles").document(userId).get().await()
        if (!snap.exists()) throw IllegalStateException("Profile document missing for user $userId")
        return snap.toUserProfile()
    }

    suspend fun updateMyProfile(userId: String, fullName: String, phone: String, bio: String, timezone: String) {
        val db = requireDb()
        db.collection("profiles").document(userId).update(
            mapOf(
                "full_name" to fullName.trim(),
                "phone" to phone.trim(),
                "bio" to bio.trim(),
                "timezone" to timezone.trim().ifBlank { "UTC" },
                "updated_at" to Instant.now().toString()
            )
        ).await()
    }

    suspend fun getApprovedTeachers(
        search: String = "",
        maxRate: Double? = null,
        minRating: Double? = null,
        minRate: Double? = null,
        minExperience: Int = 0,
        qualification: String = "",
        teachingMode: String = "all",
        sortBy: String = "rating"
    ): List<TeacherProfileDto> {
        val db = requireDb()
        val snap = db.collection("teacher_profiles")
            .whereEqualTo("verification_status", "approved")
            .get()
            .await()

        val rawTeachers = snap.documents
        val profilesMap = fetchProfilesByIds(rawTeachers.map { it.id })
        var list = rawTeachers.map { doc ->
            doc.toTeacherProfileDto(profilesMap[doc.id])
        }.filter { t ->
            t.profiles == null || t.profiles.status != "suspended"
        }

        if (minRate != null) list = list.filter { it.hourlyRate >= minRate }
        if (maxRate != null) list = list.filter { it.hourlyRate <= maxRate }
        if (minRating != null) list = list.filter { it.ratingAvg >= minRating }
        if (minExperience > 0) list = list.filter { it.yearsExperience >= minExperience }
        if (teachingMode != "all" && teachingMode.isNotBlank()) {
            list = list.filter { it.teachingMode == teachingMode }
        }
        if (qualification.isNotBlank()) {
            val q = qualification.trim().lowercase()
            list = list.filter { it.primaryQualification.lowercase().contains(q) }
        }
        if (search.isNotBlank()) {
            val q = search.trim().lowercase()
            list = list.filter { t ->
                val name = t.profiles?.fullName?.lowercase().orEmpty()
                name.contains(q) ||
                    t.headline.lowercase().contains(q) ||
                    t.bio.lowercase().contains(q) ||
                    t.primaryQualification.lowercase().contains(q)
            }
        }

        return when (sortBy) {
            "price_asc" -> list.sortedBy { it.hourlyRate }
            "price_desc" -> list.sortedByDescending { it.hourlyRate }
            "experience" -> list.sortedByDescending { it.yearsExperience }
            else -> list.sortedByDescending { it.ratingAvg }
        }
    }

    suspend fun getTeacherBusySlots(teacherId: String): List<BusySlotDto> {
        return runCatching {
            val res = client.get(webApiUrl("/api/teachers/$teacherId/slots"))
            val obj = parseJsonObjectOrThrow(res)
            val arr = obj["busySlots"]?.jsonArray ?: return@runCatching emptyList()
            arr.map { json.decodeFromJsonElement<BusySlotDto>(it) }
        }.getOrElse {
            val db = requireDb()
            val snap = db.collection("bookings")
                .whereEqualTo("teacher_id", teacherId)
                .get()
                .await()
            snap.documents
                .filter { it.str("status") in setOf("pending", "confirmed", "rescheduled") }
                .map {
                    BusySlotDto(
                        startAt = it.iso("start_at"),
                        endAt = it.iso("end_at"),
                        status = it.str("status", "confirmed")
                    )
                }
        }
    }

    suspend fun getFavoriteTeacherIds(studentId: String): Set<String> {
        val db = requireDb()
        val snap = db.collection("favorites").whereEqualTo("student_id", studentId).get().await()
        return snap.documents.mapNotNull { it.getString("teacher_id") }.toSet()
    }

    suspend fun setFavoriteTeacher(studentId: String, teacherId: String, favorited: Boolean) {
        val db = requireDb()
        val favDocId = "${studentId}_${teacherId}"
        val ref = db.collection("favorites").document(favDocId)
        if (favorited) {
            ref.set(
                mapOf(
                    "id" to favDocId,
                    "student_id" to studentId,
                    "teacher_id" to teacherId,
                    "created_at" to Instant.now().toString()
                )
            ).await()
        } else {
            ref.delete().await()
            // Also clean up any legacy random-id favorite documents if present
            val legacy = db.collection("favorites")
                .whereEqualTo("student_id", studentId)
                .whereEqualTo("teacher_id", teacherId)
                .get()
                .await()
            legacy.documents.forEach { runCatching { it.reference.delete().await() } }
        }
    }

    suspend fun getTeacherProfile(teacherId: String): TeacherProfileDto? {
        val db = requireDb()
        val doc = db.collection("teacher_profiles").document(teacherId).get().await()
        if (!doc.exists()) return null
        val profile = runCatching { getMyProfile(teacherId) }.getOrNull()
        return doc.toTeacherProfileDto(profile)
    }

    suspend fun updateTeacherProfile(
        teacherId: String,
        headline: String,
        bio: String,
        hourlyRate: Double,
        yearsExperience: Int
    ) {
        val db = requireDb()
        db.collection("teacher_profiles").document(teacherId).update(
            mapOf(
                "headline" to headline.trim(),
                "bio" to bio.trim(),
                "hourly_rate" to hourlyRate,
                "years_experience" to yearsExperience,
                "updated_at" to Instant.now().toString()
            )
        ).await()
    }

    suspend fun getSubjects(): List<SubjectDto> {
        val db = requireDb()
        val snap = db.collection("subjects").whereEqualTo("is_active", true).get().await()
        return snap.documents.map { it.toSubjectDto() }.sortedBy { it.name.lowercase() }
    }

    suspend fun getTeacherSubjects(teacherId: String): List<TeacherSubjectDto> {
        val db = requireDb()
        val snap = db.collection("teacher_subjects").whereEqualTo("teacher_id", teacherId).get().await()
        val subIds = snap.documents.mapNotNull { it.getString("subject_id") }
        val subjectsMap = fetchSubjectsByIds(subIds)
        return snap.documents.map { doc ->
            val subId = doc.str("subject_id")
            TeacherSubjectDto(
                id = doc.id,
                teacherId = doc.str("teacher_id"),
                subjectId = subId,
                hourlyRate = doc.dbl("hourly_rate", 35.0),
                proficiencyLevel = doc.str("proficiency_level", "all_levels"),
                description = doc.str("description"),
                subjects = subjectsMap[subId]
            )
        }
    }

    suspend fun addTeacherSubject(teacherId: String, subjectId: String, hourlyRate: Double, level: String) {
        val db = requireDb()
        val docId = "${teacherId}_${subjectId}"
        db.collection("teacher_subjects").document(docId).set(
            mapOf(
                "id" to docId,
                "teacher_id" to teacherId,
                "subject_id" to subjectId,
                "hourly_rate" to hourlyRate,
                "proficiency_level" to level,
                "description" to "",
                "created_at" to Instant.now().toString()
            )
        ).await()
    }

    suspend fun getAvailability(teacherId: String): List<AvailabilitySlotDto> {
        val db = requireDb()
        val snap = db.collection("availability").whereEqualTo("teacher_id", teacherId).get().await()
        return snap.documents.map { doc ->
            AvailabilitySlotDto(
                id = doc.id,
                teacherId = doc.str("teacher_id"),
                dayOfWeek = (doc.get("day_of_week") as? Number)?.toInt(),
                specificDate = doc.getString("specific_date"),
                startTime = doc.str("start_time", "09:00"),
                endTime = doc.str("end_time", "17:00"),
                timezone = doc.str("timezone", "UTC"),
                isRecurring = doc.getBoolean("is_recurring") ?: true,
                isBlocked = doc.getBoolean("is_blocked") ?: false,
                slotDurationMinutes = doc.int("slot_duration_minutes", 60)
            )
        }.sortedWith(compareBy<AvailabilitySlotDto> { it.dayOfWeek ?: 99 }.thenBy { it.startTime })
    }

    suspend fun addAvailabilitySlot(
        teacherId: String,
        dayOfWeek: Int?,
        startTime: String,
        endTime: String,
        durationMinutes: Int,
        specificDate: String? = null,
        isBlocked: Boolean = false
    ) {
        val db = requireDb()
        val ref = db.collection("availability").document()
        ref.set(
            mapOf(
                "id" to ref.id,
                "teacher_id" to teacherId,
                "day_of_week" to if (specificDate == null) dayOfWeek else null,
                "specific_date" to specificDate,
                "start_time" to startTime,
                "end_time" to endTime,
                "timezone" to "UTC",
                "is_recurring" to (specificDate == null),
                "is_blocked" to isBlocked,
                "slot_duration_minutes" to durationMinutes,
                "created_at" to Instant.now().toString()
            )
        ).await()
    }

    // -------------------------------------------------------------------------
    // Bookings, Checkout & Live Classes (Transactional Next.js Backend APIs)
    // -------------------------------------------------------------------------
    suspend fun createBooking(
        teacherId: String,
        subjectId: String,
        startAtIso: String,
        durationMinutes: Int,
        notes: String
    ): JsonObject {
        val res = client.post(webApiUrl("/api/bookings")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("teacherId", teacherId)
                    put("subjectId", subjectId)
                    put("startAt", startAtIso)
                    put("durationMinutes", durationMinutes)
                    put("studentNotes", notes)
                }
            )
        }
        return parseJsonObjectOrThrow(res)
    }

    suspend fun payBooking(
        bookingId: String,
        provider: String,
        paymentMethod: String,
        idempotencyKey: String
    ): PaymentDto {
        val checkoutRes = client.post(webApiUrl("/api/payments/checkout")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("bookingId", bookingId)
                    put("provider", provider)
                    put("paymentMethod", paymentMethod)
                    put("idempotencyKey", idempotencyKey)
                }
            )
        }
        val obj = parseJsonObjectOrThrow(checkoutRes)

        obj["payment"]?.let { payEl ->
            return json.decodeFromJsonElement<PaymentDto>(payEl)
        }

        val challenge = obj["testChallenge"] as? JsonObject
        val orderId = obj["orderId"]?.jsonPrimitive?.contentOrNull
        if (challenge != null && orderId != null) {
            val rzpPayId = challenge["paymentId"]?.jsonPrimitive?.contentOrNull ?: ""
            val rzpSig = challenge["signature"]?.jsonPrimitive?.contentOrNull ?: ""
            val verifyRes = client.post(webApiUrl("/api/payments/razorpay/verify")) {
                withFirebaseBearer()
                setBody(
                    buildJsonObject {
                        put("bookingId", bookingId)
                        put("razorpay_order_id", orderId)
                        put("razorpay_payment_id", rzpPayId)
                        put("razorpay_signature", rzpSig)
                        put("paymentMethod", paymentMethod)
                        put("idempotencyKey", idempotencyKey)
                    }
                )
            }
            val verifyObj = parseJsonObjectOrThrow(verifyRes)
            verifyObj["payment"]?.let { return json.decodeFromJsonElement(it) }
        }

        val checkoutUrl = obj["checkoutUrl"]?.jsonPrimitive?.contentOrNull
        if (!checkoutUrl.isNullOrBlank()) {
            throw IllegalStateException("Complete payment via provider checkout: $checkoutUrl")
        }

        throw IllegalStateException("Gateway order initialized ($orderId); awaiting verification webhook.")
    }

    suspend fun respondBooking(bookingId: String, action: String, notes: String = ""): JsonObject {
        val res = client.patch(webApiUrl("/api/bookings/$bookingId")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("action", action)
                    put("note", notes)
                }
            )
        }
        return parseJsonObjectOrThrow(res)
    }

    suspend fun cancelBooking(bookingId: String, reason: String): BookingDto {
        val res = client.patch(webApiUrl("/api/bookings/$bookingId")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("action", "cancel")
                    put("reason", reason)
                }
            )
        }
        val obj = parseJsonObjectOrThrow(res)
        val el = obj["booking"] ?: throw IllegalStateException("Missing booking payload")
        return json.decodeFromJsonElement(el)
    }

    suspend fun rescheduleBooking(bookingId: String, newStartIso: String, durationMinutes: Int = 60): BookingDto {
        val endIso = Instant.parse(newStartIso).plusSeconds(durationMinutes.toLong() * 60L).toString()
        val res = client.patch(webApiUrl("/api/bookings/$bookingId")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("action", "reschedule")
                    put("newStartAt", newStartIso)
                    put("newEndAt", endIso)
                    put("note", "Rescheduled via Android app")
                }
            )
        }
        val obj = parseJsonObjectOrThrow(res)
        val el = obj["booking"] ?: throw IllegalStateException("Missing booking payload")
        return json.decodeFromJsonElement(el)
    }

    suspend fun markBookingNoShow(bookingId: String, notes: String = ""): BookingDto {
        val res = client.patch(webApiUrl("/api/bookings/$bookingId")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("action", "no_show")
                    put("note", notes)
                }
            )
        }
        val obj = parseJsonObjectOrThrow(res)
        val el = obj["booking"] ?: throw IllegalStateException("Missing booking payload")
        return json.decodeFromJsonElement(el)
    }

    suspend fun getBookings(userId: String, role: UserRole): List<BookingDto> {
        val db = requireDb()
        val query: Query = when (role) {
            UserRole.ADMIN -> db.collection("bookings")
            UserRole.TEACHER -> db.collection("bookings").whereEqualTo("teacher_id", userId)
            UserRole.STUDENT -> db.collection("bookings").whereEqualTo("student_id", userId)
        }
        val docs = query.get().await().documents
        val userIds = docs.flatMap { listOfNotNull(it.getString("student_id"), it.getString("teacher_id")) }
        val subjectIds = docs.mapNotNull { it.getString("subject_id") }
        val profiles = fetchProfilesByIds(userIds)
        val subjects = fetchSubjectsByIds(subjectIds)

        return docs.map { doc ->
            val sid = doc.str("student_id")
            val tid = doc.str("teacher_id")
            val subId = doc.str("subject_id")
            BookingDto(
                id = doc.id,
                studentId = sid,
                teacherId = tid,
                subjectId = subId,
                startAt = doc.iso("start_at"),
                endAt = doc.iso("end_at"),
                durationMinutes = doc.int("duration_minutes", 60),
                status = doc.str("status", "pending"),
                hourlyRate = doc.dbl("hourly_rate"),
                totalAmount = doc.dbl("total_amount"),
                platformFee = doc.dbl("platform_fee"),
                teacherNetAmount = doc.dbl("teacher_net_amount"),
                currency = doc.str("currency", "USD"),
                studentNotes = doc.str("student_notes"),
                teacherNotes = doc.str("teacher_notes"),
                meetingRoomId = doc.getString("meeting_room_id"),
                subjects = subjects[subId],
                student = profiles[sid],
                teacher = profiles[tid],
                bookingRef = doc.str("booking_ref"),
                cancellationPolicyApplied = doc.getString("cancellation_policy_applied"),
                refundAmount = doc.dbl("refund_amount")
            )
        }.sortedByDescending { it.startAt }
    }

    suspend fun getClasses(userId: String, role: UserRole): List<OnlineClassDto> {
        val db = requireDb()
        val query: Query = when (role) {
            UserRole.ADMIN -> db.collection("classes")
            UserRole.TEACHER -> db.collection("classes").whereEqualTo("teacher_id", userId)
            UserRole.STUDENT -> db.collection("classes").whereEqualTo("student_id", userId)
        }
        return query.get().await().documents.map { doc ->
            OnlineClassDto(
                id = doc.id,
                bookingId = doc.str("booking_id"),
                teacherId = doc.str("teacher_id"),
                studentId = doc.str("student_id"),
                title = doc.str("title", "Live Class"),
                meetingProvider = doc.str("meeting_provider", "jitsi"),
                meetingUrl = doc.str("meeting_url"),
                roomCode = doc.str("room_code"),
                scheduledStart = doc.iso("scheduled_start"),
                scheduledEnd = doc.iso("scheduled_end"),
                status = doc.str("status", "scheduled"),
                sessionSummary = doc.str("session_summary")
            )
        }.sortedBy { it.scheduledStart }
    }

    suspend fun startLiveClass(classId: String): OnlineClassDto {
        val res = client.post(webApiUrl("/api/classes/$classId/start")) {
            withFirebaseBearer()
            setBody(buildJsonObject {})
        }
        val obj = parseJsonObjectOrThrow(res)
        val el = obj["class"] ?: throw IllegalStateException("Missing class payload")
        return json.decodeFromJsonElement(el)
    }

    suspend fun completeClass(classId: String, summary: String, attendanceStatus: String): OnlineClassDto {
        val res = client.post(webApiUrl("/api/classes/$classId/complete")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("sessionSummary", summary)
                    put("attendanceStatus", attendanceStatus)
                }
            )
        }
        val obj = parseJsonObjectOrThrow(res)
        val el = obj["class"] ?: throw IllegalStateException("Missing class payload")
        return json.decodeFromJsonElement(el)
    }

    // -------------------------------------------------------------------------
    // Real-Time Messaging & Firebase Storage
    // -------------------------------------------------------------------------
    suspend fun getConversations(userId: String, role: UserRole): List<ConversationDto> {
        val db = requireDb()
        val query: Query = when (role) {
            UserRole.ADMIN -> db.collection("conversations")
            UserRole.TEACHER -> db.collection("conversations").whereEqualTo("teacher_id", userId)
            UserRole.STUDENT -> db.collection("conversations").whereEqualTo("student_id", userId)
        }
        val docs = query.get().await().documents
        val profiles = fetchProfilesByIds(docs.flatMap { listOfNotNull(it.getString("student_id"), it.getString("teacher_id")) })
        return docs.map { doc ->
            val sid = doc.str("student_id")
            val tid = doc.str("teacher_id")
            ConversationDto(
                id = doc.id,
                studentId = sid,
                teacherId = tid,
                lastMessageAt = doc.iso("last_message_at"),
                lastMessagePreview = doc.str("last_message_preview"),
                bookingId = doc.getString("booking_id"),
                student = profiles[sid],
                teacher = profiles[tid]
            )
        }.sortedByDescending { it.lastMessageAt }
    }

    suspend fun getMessages(conversationId: String): List<MessageDto> {
        val db = requireDb()
        val snap = db.collection("messages")
            .whereEqualTo("conversation_id", conversationId)
            .get()
            .await()
        return snap.documents.map { doc ->
            MessageDto(
                id = doc.id,
                conversationId = doc.str("conversation_id"),
                senderId = doc.str("sender_id"),
                content = doc.str("content"),
                messageType = doc.str("message_type", "text"),
                attachmentPath = doc.getString("attachment_path"),
                attachmentName = doc.getString("attachment_name"),
                isRead = doc.getBoolean("is_read") ?: false,
                readAt = doc.getString("read_at"),
                createdAt = doc.iso("created_at")
            )
        }.sortedBy { it.createdAt }
    }

    suspend fun sendMessage(
        conversationId: String,
        senderId: String,
        content: String,
        attachmentPath: String?,
        attachmentName: String?,
        messageType: String
    ) {
        val db = requireDb()
        val now = Instant.now().toString()
        val msgRef = db.collection("messages").document()
        msgRef.set(
            mapOf(
                "id" to msgRef.id,
                "conversation_id" to conversationId,
                "sender_id" to senderId,
                "content" to content.ifBlank { attachmentName ?: "Attachment" },
                "attachment_path" to attachmentPath,
                "attachment_name" to attachmentName,
                "message_type" to messageType,
                "is_read" to false,
                "read_at" to null,
                "created_at" to now
            )
        ).await()

        db.collection("conversations").document(conversationId).update(
            mapOf(
                "last_message_at" to now,
                "last_message_preview" to content.ifBlank { attachmentName ?: "Sent an attachment" }.take(120),
                "last_message_sender_id" to senderId,
                "updated_at" to now
            )
        ).await()
    }

    suspend fun markMessagesRead(conversationId: String, currentUserId: String) {
        val db = requireDb()
        val snap = db.collection("messages")
            .whereEqualTo("conversation_id", conversationId)
            .whereEqualTo("is_read", false)
            .get()
            .await()
        val toMark = snap.documents.filter { it.str("sender_id") != currentUserId }
        if (toMark.isEmpty()) return
        val now = Instant.now().toString()
        val batch = db.batch()
        toMark.forEach { d ->
            batch.update(d.reference, mapOf("is_read" to true, "read_at" to now))
        }
        batch.commit().await()
    }

    suspend fun getUnreadMessageCounts(userId: String, role: UserRole): Map<String, Int> {
        val convs = getConversations(userId, role)
        if (convs.isEmpty()) return emptyMap()
        val counts = mutableMapOf<String, Int>()
        val db = requireDb()
        for (conv in convs) {
            val unread = runCatching {
                val snap = db.collection("messages")
                    .whereEqualTo("conversation_id", conv.id)
                    .whereEqualTo("is_read", false)
                    .get()
                    .await()
                snap.documents.count { it.str("sender_id") != userId }
            }.getOrDefault(0)
            if (unread > 0) counts[conv.id] = unread
        }
        return counts
    }

    suspend fun uploadToStorage(folder: String, objectPath: String, bytes: ByteArray, mimeType: String): String {
        val storage = requireStorage()
        val fullPath = if (objectPath.startsWith("$folder/")) objectPath else "$folder/$objectPath"
        val metadata = StorageMetadata.Builder().setContentType(mimeType).build()
        storage.reference.child(fullPath).putBytes(bytes, metadata).await()
        return fullPath
    }

    suspend fun getSignedStorageUrl(folder: String, objectPath: String): String? {
        if (objectPath.startsWith("http://") || objectPath.startsWith("https://")) return objectPath
        val storage = requireStorage()
        val fullPath = if (objectPath.startsWith("$folder/")) objectPath else "$folder/$objectPath"
        return runCatching { storage.reference.child(fullPath).downloadUrl.await().toString() }.getOrNull()
    }

    // -------------------------------------------------------------------------
    // Materials, Assignments, Qualifications, Reviews, Financials & Support
    // -------------------------------------------------------------------------
    suspend fun getMaterials(): List<LearningMaterialDto> {
        val db = requireDb()
        return db.collection("learning_materials").get().await().documents.map { doc ->
            LearningMaterialDto(
                id = doc.id,
                teacherId = doc.str("teacher_id"),
                subjectId = doc.str("subject_id"),
                title = doc.str("title"),
                description = doc.str("description"),
                filePath = doc.str("file_path"),
                fileName = doc.str("file_name"),
                fileType = doc.str("file_type", "application/pdf"),
                visibility = doc.str("visibility", "enrolled_students")
            )
        }
    }

    suspend fun createMaterial(
        teacherId: String,
        subjectId: String,
        title: String,
        description: String,
        filePath: String,
        fileName: String
    ) {
        val db = requireDb()
        val ref = db.collection("learning_materials").document()
        ref.set(
            mapOf(
                "id" to ref.id,
                "teacher_id" to teacherId,
                "subject_id" to subjectId,
                "title" to title.trim(),
                "description" to description.trim(),
                "file_path" to filePath,
                "file_name" to fileName,
                "file_type" to "application/pdf",
                "visibility" to "enrolled_students",
                "created_at" to Instant.now().toString()
            )
        ).await()
    }

    suspend fun getAssignments(userId: String, role: UserRole): List<AssignmentDto> {
        val db = requireDb()
        val docs = when (role) {
            UserRole.ADMIN -> db.collection("assignments").get().await().documents
            UserRole.TEACHER -> db.collection("assignments").whereEqualTo("teacher_id", userId).get().await().documents
            UserRole.STUDENT -> {
                val own = db.collection("assignments").whereEqualTo("student_id", userId).get().await().documents
                val open = db.collection("assignments").whereEqualTo("student_id", null).get().await().documents
                (own + open).distinctBy { it.id }
            }
        }
        return docs.map { doc ->
            AssignmentDto(
                id = doc.id,
                teacherId = doc.str("teacher_id"),
                studentId = doc.getString("student_id"),
                subjectId = doc.str("subject_id"),
                title = doc.str("title"),
                instructions = doc.str("instructions"),
                dueAt = doc.iso("due_at"),
                maxScore = doc.int("max_score", 100),
                status = doc.str("status", "published")
            )
        }.sortedByDescending { it.dueAt }
    }

    suspend fun createAssignment(
        teacherId: String,
        subjectId: String,
        title: String,
        instructions: String,
        dueAtIso: String,
        maxScore: Int
    ) {
        val db = requireDb()
        val ref = db.collection("assignments").document()
        ref.set(
            mapOf(
                "id" to ref.id,
                "teacher_id" to teacherId,
                "student_id" to null,
                "subject_id" to subjectId,
                "title" to title.trim(),
                "instructions" to instructions.trim(),
                "due_at" to dueAtIso,
                "max_score" to maxScore,
                "status" to "published",
                "created_at" to Instant.now().toString()
            )
        ).await()
    }

    suspend fun getQualifications(teacherId: String): List<QualificationDto> {
        val db = requireDb()
        val snap = db.collection("teacher_qualifications")
            .whereEqualTo("teacher_id", teacherId)
            .get()
            .await()
        return snap.documents.map { doc ->
            QualificationDto(
                id = doc.id,
                teacherId = doc.str("teacher_id"),
                title = doc.str("title"),
                institution = doc.str("institution"),
                fieldOfStudy = doc.str("field_of_study"),
                yearObtained = (doc.get("year_obtained") as? Number)?.toInt(),
                documentPath = doc.getString("document_path"),
                verificationStatus = doc.str("verification_status", "pending")
            )
        }
    }

    suspend fun submitQualification(
        teacherId: String,
        title: String,
        institution: String,
        fieldOfStudy: String,
        year: Int,
        docPath: String?
    ) {
        val db = requireDb()
        val ref = db.collection("teacher_qualifications").document()
        ref.set(
            mapOf(
                "id" to ref.id,
                "teacher_id" to teacherId,
                "title" to title.trim(),
                "institution" to institution.trim(),
                "field_of_study" to fieldOfStudy.trim(),
                "year_obtained" to year,
                "document_path" to docPath,
                "verification_status" to "pending",
                "created_at" to Instant.now().toString()
            )
        ).await()
    }

    suspend fun getReviews(teacherId: String? = null, includeHidden: Boolean = false): List<ReviewDto> {
        val db = requireDb()
        var query: Query = db.collection("reviews")
        if (!teacherId.isNullOrBlank()) {
            query = query.whereEqualTo("teacher_id", teacherId)
        }
        if (!includeHidden) {
            query = query.whereEqualTo("is_hidden", false)
        }
        val docs = query.get().await().documents
        val profiles = fetchProfilesByIds(docs.mapNotNull { it.getString("student_id") })
        return docs.map { doc ->
            val sid = doc.str("student_id")
            ReviewDto(
                id = doc.id,
                bookingId = doc.str("booking_id"),
                studentId = sid,
                teacherId = doc.str("teacher_id"),
                rating = doc.int("rating", 5),
                comment = doc.str("comment"),
                isHidden = doc.getBoolean("is_hidden") ?: false,
                createdAt = doc.iso("created_at"),
                student = profiles[sid]
            )
        }.sortedByDescending { it.createdAt }
    }

    suspend fun submitReview(bookingId: String, rating: Int, comment: String) {
        val res = client.post(webApiUrl("/api/reviews")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("bookingId", bookingId)
                    put("rating", rating)
                    put("comment", comment.trim())
                }
            )
        }
        parseJsonObjectOrThrow(res)
    }

    suspend fun getPayments(userId: String, role: UserRole): List<PaymentDto> {
        val db = requireDb()
        val query: Query = when (role) {
            UserRole.ADMIN -> db.collection("payments")
            UserRole.TEACHER -> db.collection("payments").whereEqualTo("teacher_id", userId)
            UserRole.STUDENT -> db.collection("payments").whereEqualTo("student_id", userId)
        }
        return query.get().await().documents.map { doc ->
            PaymentDto(
                id = doc.id,
                bookingId = doc.str("booking_id"),
                studentId = doc.str("student_id"),
                teacherId = doc.str("teacher_id"),
                amount = doc.dbl("amount"),
                platformFee = doc.dbl("platform_fee"),
                teacherPayout = doc.dbl("teacher_payout"),
                currency = doc.str("currency", "USD"),
                provider = doc.str("provider", "sandbox"),
                paymentMethod = doc.str("payment_method", "card"),
                receiptNumber = doc.getString("receipt_number"),
                verifiedVia = doc.str("verified_via", "sandbox"),
                failureReason = doc.getString("failure_reason"),
                status = doc.str("status", "pending"),
                paidAt = doc.getString("paid_at"),
                createdAt = doc.iso("created_at")
            )
        }.sortedByDescending { it.createdAt }
    }

    suspend fun getRefunds(userId: String, role: UserRole): List<RefundDto> {
        val db = requireDb()
        val query: Query = when (role) {
            UserRole.ADMIN -> db.collection("refunds")
            UserRole.TEACHER -> db.collection("refunds").whereEqualTo("teacher_id", userId)
            UserRole.STUDENT -> db.collection("refunds").whereEqualTo("requested_by", userId)
        }
        return query.get().await().documents.map { doc ->
            RefundDto(
                id = doc.id,
                paymentId = doc.str("payment_id"),
                bookingId = doc.str("booking_id"),
                amount = doc.dbl("amount"),
                reason = doc.str("reason"),
                status = doc.str("status", "pending"),
                createdAt = doc.iso("created_at")
            )
        }.sortedByDescending { it.createdAt }
    }

    suspend fun getPayouts(userId: String, role: UserRole): List<PayoutDto> {
        if (role == UserRole.STUDENT) return emptyList()
        val db = requireDb()
        val query: Query = if (role == UserRole.ADMIN) {
            db.collection("payouts")
        } else {
            db.collection("payouts").whereEqualTo("teacher_id", userId)
        }
        return query.get().await().documents.map { doc ->
            PayoutDto(
                id = doc.id,
                teacherId = doc.str("teacher_id"),
                amount = doc.dbl("amount"),
                currency = doc.str("currency", "USD"),
                status = doc.str("status", "paid"),
                periodStart = doc.str("period_start"),
                periodEnd = doc.str("period_end"),
                referenceCode = doc.getString("reference_code"),
                createdAt = doc.iso("created_at")
            )
        }.sortedByDescending { it.createdAt }
    }

    suspend fun getSubscriptionPlans(): List<SubscriptionPlanDto> {
        val db = requireDb()
        val snap = db.collection("subscription_plans").whereEqualTo("is_active", true).get().await()
        return snap.documents.map { doc ->
            SubscriptionPlanDto(
                id = doc.id,
                slug = doc.str("slug"),
                name = doc.str("name"),
                description = doc.str("description"),
                monthlyPriceUsd = doc.dbl("monthly_price_usd"),
                monthlyPriceInr = doc.dbl("monthly_price_inr"),
                discountPercent = doc.int("discount_percent"),
                priorityBooking = doc.getBoolean("priority_booking") ?: false
            )
        }.sortedBy { it.monthlyPriceUsd }
    }

    suspend fun subscribeUserPlan(planSlug: String, provider: String = "razorpay", currency: String = "INR"): JsonObject {
        val res = client.post(webApiUrl("/api/subscriptions")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("planSlug", planSlug)
                    put("provider", provider)
                    put("currency", currency)
                }
            )
        }
        return parseJsonObjectOrThrow(res)
    }

    suspend fun getNotifications(userId: String): List<NotificationDto> {
        val db = requireDb()
        val snap = db.collection("notifications").whereEqualTo("user_id", userId).get().await()
        return snap.documents.map { doc ->
            NotificationDto(
                id = doc.id,
                userId = doc.str("user_id"),
                title = doc.str("title"),
                body = doc.str("body"),
                type = doc.str("type", "system"),
                isRead = doc.getBoolean("is_read") ?: false,
                createdAt = doc.iso("created_at")
            )
        }.sortedByDescending { it.createdAt }
    }

    suspend fun markNotificationRead(id: String) {
        val db = requireDb()
        db.collection("notifications").document(id).update("is_read", true).await()
    }

    suspend fun getComplaints(userId: String, role: UserRole): List<ComplaintDto> {
        val db = requireDb()
        val query: Query = if (role == UserRole.ADMIN) {
            db.collection("complaints")
        } else {
            db.collection("complaints").whereEqualTo("reporter_id", userId)
        }
        return query.get().await().documents.map { doc ->
            ComplaintDto(
                id = doc.id,
                reporterId = doc.str("reporter_id"),
                category = doc.str("category"),
                subject = doc.str("subject"),
                description = doc.str("description"),
                status = doc.str("status", "open"),
                resolutionNotes = doc.getString("resolution_notes"),
                createdAt = doc.iso("created_at")
            )
        }.sortedByDescending { it.createdAt }
    }

    suspend fun createComplaint(reporterId: String, category: String, subject: String, description: String) {
        val db = requireDb()
        val ref = db.collection("complaints").document()
        ref.set(
            mapOf(
                "id" to ref.id,
                "reporter_id" to reporterId,
                "category" to category,
                "subject" to subject.trim(),
                "description" to description.trim(),
                "status" to "open",
                "resolution_notes" to null,
                "created_at" to Instant.now().toString()
            )
        ).await()
    }

    // -------------------------------------------------------------------------
    // Admin Operations (Server-Enforced Admin Endpoints + Firestore Reads)
    // -------------------------------------------------------------------------
    suspend fun getAllUsers(): List<UserProfile> {
        val db = requireDb()
        return db.collection("profiles").get().await().documents.map { it.toUserProfile() }
    }

    suspend fun getPendingTeachers(): List<TeacherProfileDto> {
        val db = requireDb()
        val docs = db.collection("teacher_profiles").get().await().documents
        val profiles = fetchProfilesByIds(docs.map { it.id })
        return docs.map { it.toTeacherProfileDto(profiles[it.id]) }
    }

    suspend fun verifyTeacherDecision(
        teacherId: String,
        decision: String,
        reason: String? = null,
        requestedDocs: List<String> = emptyList()
    ) {
        val res = client.post(webApiUrl("/api/admin/verify-teacher")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("teacherId", teacherId)
                    put("decision", decision)
                    if (!reason.isNullOrBlank()) put("reason", reason)
                    putJsonArray("requestedDocuments") { requestedDocs.forEach { add(it) } }
                }
            )
        }
        parseJsonObjectOrThrow(res)
    }

    suspend fun updateUserStatusAdmin(userId: String, newStatus: String, reason: String? = null): JsonObject {
        val res = client.patch(webApiUrl("/api/admin/users")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("userId", userId)
                    put("status", newStatus)
                    if (!reason.isNullOrBlank()) put("reason", reason)
                }
            )
        }
        return parseJsonObjectOrThrow(res)
    }

    suspend fun archiveSubject(subjectId: String, isActive: Boolean) {
        val res = client.patch(webApiUrl("/api/admin/subjects")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("id", subjectId)
                    put("isActive", isActive)
                }
            )
        }
        parseJsonObjectOrThrow(res)
    }

    suspend fun createSubject(name: String, category: String, description: String) {
        val res = client.post(webApiUrl("/api/admin/subjects")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("name", name.trim())
                    put("category", category.trim())
                    put("description", description.trim())
                }
            )
        }
        parseJsonObjectOrThrow(res)
    }

    suspend fun moderateReviewAdmin(reviewId: String, isHidden: Boolean) {
        val res = client.post(webApiUrl("/api/admin/operations")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("action", "review_moderate")
                    put("reviewId", reviewId)
                    put("isHidden", isHidden)
                }
            )
        }
        parseJsonObjectOrThrow(res)
    }

    suspend fun publishAnnouncementAdmin(title: String, body: String, targetRole: String = "all") {
        val res = client.post(webApiUrl("/api/admin/operations")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("action", "announcement_create")
                    put("title", title.trim())
                    put("body", body.trim())
                    put("targetRole", targetRole)
                    put("isPublished", true)
                }
            )
        }
        parseJsonObjectOrThrow(res)
    }

    suspend fun resolveComplaint(complaintId: String, status: String, notes: String) {
        val res = client.post(webApiUrl("/api/admin/operations")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("action", "complaint_update")
                    put("complaintId", complaintId)
                    put("status", status)
                    put("resolutionNotes", notes.trim())
                }
            )
        }
        parseJsonObjectOrThrow(res)
    }

    suspend fun processRefundAdmin(refundId: String, approve: Boolean): JsonObject {
        val res = client.post(webApiUrl("/api/admin/operations")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("action", "refund_process")
                    put("refundId", refundId)
                    put("approve", approve)
                }
            )
        }
        return parseJsonObjectOrThrow(res)
    }

    suspend fun createTeacherPayoutAdmin(
        teacherId: String,
        referenceCode: String? = null,
        currency: String = "USD"
    ): PayoutDto {
        val res = client.post(webApiUrl("/api/admin/operations")) {
            withFirebaseBearer()
            setBody(
                buildJsonObject {
                    put("action", "payout_disburse")
                    put("teacherId", teacherId)
                    put("currency", currency)
                    if (!referenceCode.isNullOrBlank()) put("referenceCode", referenceCode)
                }
            )
        }
        val obj = parseJsonObjectOrThrow(res)
        val el = obj["payout"] ?: throw IllegalStateException("Missing payout response")
        return json.decodeFromJsonElement(el)
    }

    suspend fun getAuditLogs(): List<AuditLogDto> {
        val db = requireDb()
        val snap = db.collection("audit_logs").get().await()
        return snap.documents.map { doc ->
            AuditLogDto(
                id = doc.id,
                actorRole = doc.getString("actor_role"),
                action = doc.str("action"),
                entityType = doc.str("entity_type"),
                entityId = doc.getString("entity_id"),
                createdAt = doc.iso("created_at")
            )
        }.sortedByDescending { it.createdAt }.take(50)
    }

    // -------------------------------------------------------------------------
    // MENTORA AI Persistence & Backend AI API
    // -------------------------------------------------------------------------
    suspend fun getAiChatMessages(userId: String): List<AiChatMessageDto> {
        val db = requireDb()
        val snap = db.collection("ai_chat_messages").whereEqualTo("user_id", userId).get().await()
        return snap.documents.map { it.toAiChatMessageDto() }.sortedBy { it.createdAt }
    }

    suspend fun sendAiPrompt(userId: String, prompt: String, intent: String): List<AiChatMessageDto> {
        // Prefer server-side AI endpoint so Gemini/OpenAI keys never ship in Android client
        val apiResult = runCatching {
            val res = client.post(webApiUrl("/api/ai/chat")) {
                withFirebaseBearer()
                setBody(
                    buildJsonObject {
                        put("message", prompt.trim())
                        put("intent", intent)
                    }
                )
            }
            val obj = parseJsonObjectOrThrow(res)
            val msgs = obj["messages"]?.jsonArray
            msgs?.map { json.decodeFromJsonElement<AiChatMessageDto>(it) }
                ?: emptyList()
        }.getOrNull()

        if (!apiResult.isNullOrEmpty()) return apiResult

        val fallbackReply = when (intent) {
            "practice_questions" -> "AI Practice Questions for \"$prompt\":\n1. State core definitions & assumptions.\n2. Solve a complete example step-by-step.\n3. Verify edge cases with a verified MENTORA educator."
            "teacher_questions" -> "Questions to ask your MENTORA teacher about \"$prompt\":\n1. Could we walk through a worked problem together?\n2. What exam edge cases are tested most frequently?"
            else -> "AI-Generated Concept Breakdown for \"$prompt\":\n1. Clarify the governing rule.\n2. Work 2-3 graduated exercises.\n3. Confirm formal exam conventions with your teacher."
        }
        return insertAiChatPairDirect(userId, prompt.trim(), fallbackReply, intent)
    }

    private suspend fun insertAiChatPairDirect(
        userId: String,
        userText: String,
        aiReply: String,
        mode: String = "assistant"
    ): List<AiChatMessageDto> {
        val db = requireDb()
        val t1 = Instant.now().toString()
        val t2 = Instant.now().plusMillis(10).toString()
        val uRef = db.collection("ai_chat_messages").document()
        val aRef = db.collection("ai_chat_messages").document()
        val uDto = AiChatMessageDto(id = uRef.id, userId = userId, role = "user", mode = mode, content = userText, isSaved = false, createdAt = t1)
        val aDto = AiChatMessageDto(id = aRef.id, userId = userId, role = "assistant", mode = mode, content = aiReply, isSaved = false, createdAt = t2)
        uRef.set(mapOf("id" to uRef.id, "user_id" to userId, "role" to "user", "mode" to mode, "content" to userText, "is_saved" to false, "created_at" to t1)).await()
        aRef.set(mapOf("id" to aRef.id, "user_id" to userId, "role" to "assistant", "mode" to mode, "content" to aiReply, "is_saved" to false, "created_at" to t2)).await()
        return listOf(uDto, aDto)
    }

    suspend fun toggleAiMessageSaved(messageId: String, isSaved: Boolean): AiChatMessageDto {
        val db = requireDb()
        val ref = db.collection("ai_chat_messages").document(messageId)
        ref.update("is_saved", isSaved).await()
        return ref.get().await().toAiChatMessageDto()
    }

    suspend fun clearUnsavedAiChat(userId: String) {
        val db = requireDb()
        val snap = db.collection("ai_chat_messages")
            .whereEqualTo("user_id", userId)
            .whereEqualTo("is_saved", false)
            .get()
            .await()
        val batch = db.batch()
        snap.documents.forEach { batch.delete(it.reference) }
        batch.commit().await()
    }

    suspend fun getAiStudyPlans(userId: String): List<AiStudyPlanDto> {
        val db = requireDb()
        val snap = db.collection("ai_study_plans").whereEqualTo("user_id", userId).get().await()
        return snap.documents.map { it.toAiStudyPlanDto() }.sortedByDescending { it.createdAt }
    }

    suspend fun insertAiStudyPlan(
        userId: String,
        subject: String,
        level: String,
        objective: String,
        targetDate: String,
        hoursPerWeek: Int,
        milestones: List<AiStudyMilestoneDto>
    ): AiStudyPlanDto {
        val db = requireDb()
        val ref = db.collection("ai_study_plans").document()
        val now = Instant.now().toString()
        val planItems = milestones.map { m ->
            mapOf(
                "id" to m.id,
                "weekLabel" to m.weekLabel,
                "title" to m.title,
                "description" to m.description,
                "tasks" to m.tasks,
                "completed" to m.completed
            )
        }
        ref.set(
            mapOf(
                "id" to ref.id,
                "user_id" to userId,
                "subject" to subject,
                "academic_level" to level,
                "learning_objective" to objective,
                "target_date" to targetDate,
                "hours_per_week" to hoursPerWeek,
                "plan_items" to planItems,
                "created_at" to now
            )
        ).await()
        return AiStudyPlanDto(
            id = ref.id,
            userId = userId,
            subject = subject,
            academicLevel = level,
            learningObjective = objective,
            targetDate = targetDate,
            hoursPerWeek = hoursPerWeek,
            planItems = milestones,
            createdAt = now
        )
    }

    suspend fun updateAiPlanMilestones(planId: String, milestones: List<AiStudyMilestoneDto>): AiStudyPlanDto {
        val db = requireDb()
        val ref = db.collection("ai_study_plans").document(planId)
        val planItems = milestones.map { m ->
            mapOf(
                "id" to m.id,
                "weekLabel" to m.weekLabel,
                "title" to m.title,
                "description" to m.description,
                "tasks" to m.tasks,
                "completed" to m.completed
            )
        }
        ref.update("plan_items", planItems).await()
        return ref.get().await().toAiStudyPlanDto()
    }

    suspend fun getAiObjectives(userId: String): List<AiLearningObjectiveDto> {
        val db = requireDb()
        val snap = db.collection("ai_learning_objectives").whereEqualTo("user_id", userId).get().await()
        return snap.documents.map { it.toAiObjectiveDto() }.sortedByDescending { it.createdAt }
    }

    suspend fun insertAiObjectives(
        userId: String,
        classId: String?,
        titles: List<String>,
        source: String
    ): List<AiLearningObjectiveDto> {
        val db = requireDb()
        val now = Instant.now().toString()
        val created = mutableListOf<AiLearningObjectiveDto>()
        for (title in titles) {
            val ref = db.collection("ai_learning_objectives").document()
            ref.set(
                mapOf(
                    "id" to ref.id,
                    "user_id" to userId,
                    "class_id" to classId,
                    "title" to title,
                    "source" to source,
                    "is_completed" to false,
                    "created_at" to now
                )
            ).await()
            created.add(
                AiLearningObjectiveDto(
                    id = ref.id,
                    userId = userId,
                    classId = classId,
                    title = title,
                    source = source,
                    isCompleted = false,
                    createdAt = now
                )
            )
        }
        return created
    }

    suspend fun toggleAiObjective(objectiveId: String, isCompleted: Boolean): AiLearningObjectiveDto {
        val db = requireDb()
        val ref = db.collection("ai_learning_objectives").document(objectiveId)
        ref.update("is_completed", isCompleted).await()
        return ref.get().await().toAiObjectiveDto()
    }
}

// =============================================================================
// DocumentSnapshot Mapping Helpers (Firestore -> Strongly Typed Kotlin DTOs)
// =============================================================================
private fun DocumentSnapshot.str(key: String, default: String = ""): String = getString(key) ?: default

private fun DocumentSnapshot.dbl(key: String, default: Double = 0.0): Double =
    (get(key) as? Number)?.toDouble() ?: default

private fun DocumentSnapshot.int(key: String, default: Int = 0): Int =
    (get(key) as? Number)?.toInt() ?: default

private fun DocumentSnapshot.iso(key: String): String {
    return when (val v = get(key)) {
        is String -> v
        is Timestamp -> Instant.ofEpochSecond(v.seconds, v.nanoseconds.toLong()).toString()
        else -> ""
    }
}

private fun DocumentSnapshot.strList(key: String, default: List<String> = emptyList()): List<String> {
    val raw = get(key) as? List<*> ?: return default
    return raw.mapNotNull { it?.toString() }
}

private fun DocumentSnapshot.toUserProfile(): UserProfile {
    val role = when (str("role", "student").lowercase()) {
        "admin" -> UserRole.ADMIN
        "teacher" -> UserRole.TEACHER
        else -> UserRole.STUDENT
    }
    return UserProfile(
        id = id,
        email = str("email"),
        fullName = str("full_name"),
        avatarUrl = getString("avatar_url"),
        phone = getString("phone"),
        role = role,
        status = str("status", "active"),
        timezone = str("timezone", "UTC"),
        preferredTheme = str("preferred_theme", "system"),
        bio = str("bio")
    )
}

private fun DocumentSnapshot.toSubjectDto(): SubjectDto = SubjectDto(
    id = id,
    name = str("name"),
    slug = str("slug"),
    category = str("category"),
    description = str("description"),
    iconName = str("icon_name", "BookOpen"),
    isActive = getBoolean("is_active") ?: true
)

private fun DocumentSnapshot.toTeacherProfileDto(profile: UserProfile?): TeacherProfileDto = TeacherProfileDto(
    id = id,
    headline = str("headline"),
    bio = str("bio"),
    yearsExperience = int("years_experience", 0),
    hourlyRate = dbl("hourly_rate", 35.0),
    currency = str("currency", "USD"),
    verificationStatus = str("verification_status", "pending"),
    ratingAvg = dbl("rating_avg", 0.0),
    reviewCount = int("review_count", 0),
    totalSessions = int("total_sessions", 0),
    commissionRate = dbl("commission_rate", 15.0),
    languages = strList("languages", listOf("English")),
    isFeatured = getBoolean("is_featured") ?: false,
    profiles = profile,
    primaryQualification = str("primary_qualification"),
    teachingMode = str("teaching_mode", "online"),
    rejectionReason = getString("rejection_reason"),
    teachingMethodology = str("teaching_methodology")
)

private fun DocumentSnapshot.toAiChatMessageDto(): AiChatMessageDto = AiChatMessageDto(
    id = id,
    userId = str("user_id"),
    role = str("role", "assistant"),
    mode = str("mode", "assistant"),
    content = str("content"),
    isSaved = getBoolean("is_saved") ?: false,
    createdAt = iso("created_at")
)

private fun DocumentSnapshot.toAiStudyPlanDto(): AiStudyPlanDto {
    val rawItems = get("plan_items") as? List<*> ?: emptyList<Any>()
    val milestones = rawItems.mapIndexedNotNull { idx, item ->
        val map = item as? Map<*, *> ?: return@mapIndexedNotNull null
        AiStudyMilestoneDto(
            id = map["id"]?.toString() ?: "ms-${idx + 1}",
            weekLabel = map["weekLabel"]?.toString() ?: "",
            title = map["title"]?.toString() ?: "",
            description = map["description"]?.toString() ?: "",
            tasks = (map["tasks"] as? List<*>)?.mapNotNull { it?.toString() } ?: emptyList(),
            completed = map["completed"] as? Boolean ?: false
        )
    }
    return AiStudyPlanDto(
        id = id,
        userId = str("user_id"),
        subject = str("subject"),
        academicLevel = str("academic_level"),
        learningObjective = str("learning_objective"),
        targetDate = str("target_date"),
        hoursPerWeek = int("hours_per_week", 6),
        planItems = milestones,
        createdAt = iso("created_at")
    )
}

private fun DocumentSnapshot.toAiObjectiveDto(): AiLearningObjectiveDto = AiLearningObjectiveDto(
    id = id,
    userId = str("user_id"),
    classId = getString("class_id"),
    title = str("title"),
    source = str("source", "ai_extracted"),
    isCompleted = getBoolean("is_completed") ?: false,
    createdAt = iso("created_at")
)
