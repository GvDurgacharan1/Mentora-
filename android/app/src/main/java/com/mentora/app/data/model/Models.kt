package com.mentora.app.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
enum class UserRole {
    @SerialName("student") STUDENT,
    @SerialName("teacher") TEACHER,
    @SerialName("admin") ADMIN
}

@Serializable
data class AuthTokenResponse(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String = "",
    @SerialName("expires_in") val expiresIn: Long = 3600,
    val user: AuthUserDto? = null
)

@Serializable
data class AuthUserDto(
    val id: String,
    val email: String? = null
)

@Serializable
data class UserProfile(
    val id: String,
    val email: String,
    @SerialName("full_name") val fullName: String = "",
    @SerialName("avatar_url") val avatarUrl: String? = null,
    val phone: String? = null,
    val role: UserRole = UserRole.STUDENT,
    val status: String = "active",
    val timezone: String = "UTC",
    @SerialName("preferred_theme") val preferredTheme: String = "system",
    val bio: String = ""
)

@Serializable
data class TeacherProfileDto(
    val id: String,
    val headline: String = "",
    val bio: String = "",
    @SerialName("years_experience") val yearsExperience: Int = 0,
    @SerialName("hourly_rate") val hourlyRate: Double = 35.0,
    val currency: String = "USD",
    @SerialName("verification_status") val verificationStatus: String = "pending",
    @SerialName("rating_avg") val ratingAvg: Double = 0.0,
    @SerialName("review_count") val reviewCount: Int = 0,
    @SerialName("total_sessions") val totalSessions: Int = 0,
    @SerialName("commission_rate") val commissionRate: Double = 15.0,
    val languages: List<String> = listOf("English"),
    @SerialName("is_featured") val isFeatured: Boolean = false,
    val profiles: UserProfile? = null,
    @SerialName("primary_qualification") val primaryQualification: String = "",
    @SerialName("teaching_mode") val teachingMode: String = "online",
    @SerialName("rejection_reason") val rejectionReason: String? = null,
    @SerialName("teaching_methodology") val teachingMethodology: String = ""
)

@Serializable
data class SubjectDto(
    val id: String,
    val name: String,
    val slug: String,
    val category: String,
    val description: String = "",
    @SerialName("icon_name") val iconName: String = "BookOpen",
    @SerialName("is_active") val isActive: Boolean = true
)

@Serializable
data class TeacherSubjectDto(
    val id: String,
    @SerialName("teacher_id") val teacherId: String,
    @SerialName("subject_id") val subjectId: String,
    @SerialName("hourly_rate") val hourlyRate: Double,
    @SerialName("proficiency_level") val proficiencyLevel: String = "all_levels",
    val description: String = "",
    val subjects: SubjectDto? = null
)

@Serializable
data class AvailabilitySlotDto(
    val id: String,
    @SerialName("teacher_id") val teacherId: String,
    @SerialName("day_of_week") val dayOfWeek: Int? = null,
    @SerialName("specific_date") val specificDate: String? = null,
    @SerialName("start_time") val startTime: String,
    @SerialName("end_time") val endTime: String,
    val timezone: String = "UTC",
    @SerialName("is_recurring") val isRecurring: Boolean = true,
    @SerialName("is_blocked") val isBlocked: Boolean = false,
    @SerialName("slot_duration_minutes") val slotDurationMinutes: Int = 60
)

@Serializable
data class BusySlotDto(
    @SerialName("start_at") val startAt: String,
    @SerialName("end_at") val endAt: String,
    val status: String = "confirmed"
)

@Serializable
data class BookingDto(
    val id: String,
    @SerialName("student_id") val studentId: String,
    @SerialName("teacher_id") val teacherId: String,
    @SerialName("subject_id") val subjectId: String,
    @SerialName("start_at") val startAt: String,
    @SerialName("end_at") val endAt: String,
    @SerialName("duration_minutes") val durationMinutes: Int = 60,
    val status: String = "pending",
    @SerialName("hourly_rate") val hourlyRate: Double = 0.0,
    @SerialName("total_amount") val totalAmount: Double = 0.0,
    @SerialName("platform_fee") val platformFee: Double = 0.0,
    @SerialName("teacher_net_amount") val teacherNetAmount: Double = 0.0,
    val currency: String = "USD",
    @SerialName("student_notes") val studentNotes: String = "",
    @SerialName("teacher_notes") val teacherNotes: String = "",
    @SerialName("meeting_room_id") val meetingRoomId: String? = null,
    val subjects: SubjectDto? = null,
    val student: UserProfile? = null,
    val teacher: UserProfile? = null,
    @SerialName("booking_ref") val bookingRef: String = "",
    @SerialName("cancellation_policy_applied") val cancellationPolicyApplied: String? = null,
    @SerialName("refund_amount") val refundAmount: Double = 0.0
)

@Serializable
data class PaymentDto(
    val id: String,
    @SerialName("booking_id") val bookingId: String,
    @SerialName("student_id") val studentId: String = "",
    @SerialName("teacher_id") val teacherId: String = "",
    val amount: Double,
    @SerialName("platform_fee") val platformFee: Double = 0.0,
    @SerialName("teacher_payout") val teacherPayout: Double = 0.0,
    val currency: String = "USD",
    val provider: String = "sandbox",
    @SerialName("payment_method") val paymentMethod: String = "card",
    @SerialName("receipt_number") val receiptNumber: String? = null,
    @SerialName("verified_via") val verifiedVia: String = "sandbox",
    @SerialName("failure_reason") val failureReason: String? = null,
    val status: String = "pending",
    @SerialName("paid_at") val paidAt: String? = null,
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class RefundDto(
    val id: String,
    @SerialName("payment_id") val paymentId: String,
    @SerialName("booking_id") val bookingId: String,
    val amount: Double,
    val reason: String = "",
    val status: String = "pending",
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class PayoutDto(
    val id: String,
    @SerialName("teacher_id") val teacherId: String,
    val amount: Double,
    val currency: String = "USD",
    val status: String = "paid",
    @SerialName("period_start") val periodStart: String = "",
    @SerialName("period_end") val periodEnd: String = "",
    @SerialName("reference_code") val referenceCode: String? = null,
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class SubscriptionPlanDto(
    val id: String,
    val slug: String,
    val name: String,
    val description: String = "",
    @SerialName("monthly_price_usd") val monthlyPriceUsd: Double = 0.0,
    @SerialName("monthly_price_inr") val monthlyPriceInr: Double = 0.0,
    @SerialName("discount_percent") val discountPercent: Int = 0,
    @SerialName("priority_booking") val priorityBooking: Boolean = false
)

@Serializable
data class ConversationDto(
    val id: String,
    @SerialName("student_id") val studentId: String,
    @SerialName("teacher_id") val teacherId: String,
    @SerialName("last_message_at") val lastMessageAt: String = "",
    @SerialName("last_message_preview") val lastMessagePreview: String = "",
    @SerialName("booking_id") val bookingId: String? = null,
    val student: UserProfile? = null,
    val teacher: UserProfile? = null
)

@Serializable
data class MessageDto(
    val id: String,
    @SerialName("conversation_id") val conversationId: String,
    @SerialName("sender_id") val senderId: String,
    val content: String,
    @SerialName("message_type") val messageType: String = "text",
    @SerialName("attachment_path") val attachmentPath: String? = null,
    @SerialName("attachment_name") val attachmentName: String? = null,
    @SerialName("is_read") val isRead: Boolean = false,
    @SerialName("read_at") val readAt: String? = null,
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class OnlineClassDto(
    val id: String,
    @SerialName("booking_id") val bookingId: String,
    @SerialName("teacher_id") val teacherId: String,
    @SerialName("student_id") val studentId: String,
    val title: String,
    @SerialName("meeting_provider") val meetingProvider: String = "jitsi",
    @SerialName("meeting_url") val meetingUrl: String,
    @SerialName("room_code") val roomCode: String,
    @SerialName("scheduled_start") val scheduledStart: String,
    @SerialName("scheduled_end") val scheduledEnd: String,
    val status: String = "scheduled",
    @SerialName("session_summary") val sessionSummary: String = ""
)

@Serializable
data class LearningMaterialDto(
    val id: String,
    @SerialName("teacher_id") val teacherId: String,
    @SerialName("subject_id") val subjectId: String,
    val title: String,
    val description: String = "",
    @SerialName("file_path") val filePath: String,
    @SerialName("file_name") val fileName: String,
    @SerialName("file_type") val fileType: String = "application/pdf",
    val visibility: String = "enrolled_students"
)

@Serializable
data class AssignmentDto(
    val id: String,
    @SerialName("teacher_id") val teacherId: String,
    @SerialName("student_id") val studentId: String? = null,
    @SerialName("subject_id") val subjectId: String,
    val title: String,
    val instructions: String = "",
    @SerialName("due_at") val dueAt: String,
    @SerialName("max_score") val maxScore: Int = 100,
    val status: String = "published"
)

@Serializable
data class ReviewDto(
    val id: String,
    @SerialName("booking_id") val bookingId: String,
    @SerialName("student_id") val studentId: String,
    @SerialName("teacher_id") val teacherId: String,
    val rating: Int,
    val comment: String = "",
    @SerialName("is_hidden") val isHidden: Boolean = false,
    @SerialName("created_at") val createdAt: String = "",
    val student: UserProfile? = null
)

@Serializable
data class NotificationDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    val title: String,
    val body: String,
    val type: String = "system",
    @SerialName("is_read") val isRead: Boolean = false,
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class ComplaintDto(
    val id: String,
    @SerialName("reporter_id") val reporterId: String,
    val category: String,
    val subject: String,
    val description: String,
    val status: String = "open",
    @SerialName("resolution_notes") val resolutionNotes: String? = null,
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class QualificationDto(
    val id: String,
    @SerialName("teacher_id") val teacherId: String,
    val title: String,
    val institution: String,
    @SerialName("field_of_study") val fieldOfStudy: String = "",
    @SerialName("year_obtained") val yearObtained: Int? = null,
    @SerialName("document_path") val documentPath: String? = null,
    @SerialName("verification_status") val verificationStatus: String = "pending"
)

@Serializable
data class AuditLogDto(
    val id: String,
    @SerialName("actor_role") val actorRole: String? = null,
    val action: String,
    @SerialName("entity_type") val entityType: String,
    @SerialName("entity_id") val entityId: String? = null,
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class AiChatMessageDto(
    val id: String,
    @SerialName("user_id") val userId: String = "",
    val role: String = "assistant",
    val mode: String = "assistant",
    val content: String = "",
    @SerialName("is_saved") val isSaved: Boolean = false,
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class AiStudyMilestoneDto(
    val id: String,
    val weekLabel: String = "",
    val title: String = "",
    val description: String = "",
    val tasks: List<String> = emptyList(),
    val completed: Boolean = false
)

@Serializable
data class AiStudyPlanDto(
    val id: String,
    @SerialName("user_id") val userId: String = "",
    val subject: String = "",
    @SerialName("academic_level") val academicLevel: String = "",
    @SerialName("learning_objective") val learningObjective: String = "",
    @SerialName("target_date") val targetDate: String = "",
    @SerialName("hours_per_week") val hoursPerWeek: Int = 6,
    @SerialName("plan_items") val planItems: List<AiStudyMilestoneDto> = emptyList(),
    @SerialName("created_at") val createdAt: String = ""
)

@Serializable
data class AiLearningObjectiveDto(
    val id: String,
    @SerialName("user_id") val userId: String = "",
    @SerialName("class_id") val classId: String? = null,
    val title: String = "",
    val source: String = "ai_extracted",
    @SerialName("is_completed") val isCompleted: Boolean = false,
    @SerialName("created_at") val createdAt: String = ""
)
