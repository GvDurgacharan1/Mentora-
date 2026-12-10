package com.mentora.app

import com.mentora.app.data.model.BookingDto
import com.mentora.app.data.model.PaymentDto
import com.mentora.app.data.model.PayoutDto
import com.mentora.app.data.model.RefundDto
import com.mentora.app.data.model.SubscriptionPlanDto
import com.mentora.app.data.model.TeacherProfileDto
import com.mentora.app.data.model.UserProfile
import com.mentora.app.data.model.UserRole
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BookingLogicTest {
    @Test
    fun roleMappingCoversAllThreeRoles() {
        assertEquals(3, UserRole.entries.size)
        assertEquals(UserRole.STUDENT, UserRole.valueOf("STUDENT"))
        assertEquals(UserRole.TEACHER, UserRole.valueOf("TEACHER"))
        assertEquals(UserRole.ADMIN, UserRole.valueOf("ADMIN"))
    }

    @Test
    fun teacherProfileSupportsVerificationRejectionAndMethodologyFields() {
        val rejected = TeacherProfileDto(
            id = "teacher-1",
            headline = "Math Educator",
            verificationStatus = "rejected",
            primaryQualification = "M.Sc. Mathematics",
            teachingMode = "hybrid",
            rejectionReason = "Transcript missing registrar seal",
            teachingMethodology = "Diagnostic review and problem drills"
        )
        assertEquals("rejected", rejected.verificationStatus)
        assertEquals("M.Sc. Mathematics", rejected.primaryQualification)
        assertEquals("hybrid", rejected.teachingMode)
        assertEquals("Transcript missing registrar seal", rejected.rejectionReason)
        assertEquals("Diagnostic review and problem drills", rejected.teachingMethodology)

        val approved = TeacherProfileDto(
            id = "teacher-2",
            verificationStatus = "approved",
            profiles = UserProfile(id = "teacher-2", email = "t@mentora.edu", fullName = "Dr. Ray", role = UserRole.TEACHER)
        )
        assertNull(approved.rejectionReason)
        assertEquals(UserRole.TEACHER, approved.profiles?.role)
    }

    @Test
    fun bookingDtoSupportsBookingReferenceAndCancellationFields() {
        val booking = BookingDto(
            id = "bk-101",
            studentId = "stu-1",
            teacherId = "teacher-2",
            subjectId = "sub-1",
            startAt = "2026-12-20T14:00:00Z",
            endAt = "2026-12-20T15:00:00Z",
            status = "no_show",
            bookingRef = "MNT-8F29A10C",
            cancellationPolicyApplied = "free_24h_full_refund",
            refundAmount = 45.0
        )
        assertEquals("MNT-8F29A10C", booking.bookingRef)
        assertEquals("no_show", booking.status)
        assertEquals("free_24h_full_refund", booking.cancellationPolicyApplied)
        assertEquals(45.0, booking.refundAmount, 0.001)
    }

    @Test
    fun financialModelsCalculateTeacherAvailableBalanceAccurately() {
        val payment = PaymentDto(
            id = "pay-1",
            bookingId = "bk-101",
            amount = 100.0,
            platformFee = 15.0,
            teacherPayout = 85.0,
            provider = "razorpay",
            paymentMethod = "upi",
            receiptNumber = "RCPT-112233",
            status = "paid"
        )
        val refund = RefundDto(id = "ref-1", paymentId = "pay-1", bookingId = "bk-101", amount = 20.0, status = "processed")
        val payout = PayoutDto(id = "po-1", teacherId = "teacher-2", amount = 40.0, status = "paid", referenceCode = "PAYOUT-99")
        val plan = SubscriptionPlanDto(id = "pl-1", slug = "premium", name = "Premium", monthlyPriceUsd = 29.0, monthlyPriceInr = 2399.0, discountPercent = 15)

        val available = payment.teacherPayout - refund.amount - payout.amount
        assertEquals(25.0, available, 0.001)
        assertEquals("razorpay", payment.provider)
        assertEquals("RCPT-112233", payment.receiptNumber)
        assertEquals("premium", plan.slug)
        assertEquals(15, plan.discountPercent)
    }
}
