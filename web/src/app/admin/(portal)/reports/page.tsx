import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  getDocsMapByIds,
  hydrateBookings,
  hydrateTeachers,
  listCollection,
} from "@/lib/firebase/serverStore";
import { AdminReportsClient } from "./AdminReportsClient";
import type {
  Booking,
  Payment,
  PayoutRecord,
  Profile,
  StudentProfile,
  SubscriptionPlan,
  TeacherProfile,
  UserSubscription,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [
    rawBookings,
    payments,
    profiles,
    payouts,
    subscriptions,
    plans,
    rawTeacherProfiles,
    rawStudentProfiles,
  ] = await Promise.all([
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS),
    listCollection<Payment>(db, COLLECTIONS.PAYMENTS),
    listCollection<Profile>(db, COLLECTIONS.PROFILES),
    listCollection<PayoutRecord>(db, COLLECTIONS.PAYOUTS),
    listCollection<UserSubscription>(db, COLLECTIONS.SUBSCRIPTIONS),
    listCollection<SubscriptionPlan>(db, COLLECTIONS.SUBSCRIPTION_PLANS),
    listCollection<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES),
    listCollection<StudentProfile>(db, COLLECTIONS.STUDENT_PROFILES),
  ]);

  const [bookings, teacherProfiles, studentProfileMap] = await Promise.all([
    hydrateBookings(db, rawBookings),
    hydrateTeachers(db, rawTeacherProfiles),
    getDocsMapByIds<Profile>(
      db,
      COLLECTIONS.PROFILES,
      rawStudentProfiles.map((s) => s.id)
    ),
  ]);
  const studentProfiles = rawStudentProfiles.map((s) => ({
    ...s,
    profiles: studentProfileMap[s.id]
      ? { status: studentProfileMap[s.id].status }
      : null,
  }));

  const byBookingStatus: Record<string, number> = {};
  const subjMap = new Map<string, { name: string; category: string; bookingsCount: number; grossUsd: number }>();

  (bookings ?? []).forEach((b) => {
    byBookingStatus[b.status] = (byBookingStatus[b.status] ?? 0) + 1;
    const subInfo = b.subjects as { name?: string; category?: string } | null;
    const subName = subInfo?.name || "Other";
    const subCat = subInfo?.category || "Academic";
    const prev = subjMap.get(subName) ?? {
      name: subName,
      category: subCat,
      bookingsCount: 0,
      grossUsd: 0,
    };
    prev.bookingsCount += 1;
    prev.grossUsd += Number(b.total_amount);
    subjMap.set(subName, prev);
  });

  const popularSubjects = Array.from(subjMap.values()).sort(
    (a, b) => b.bookingsCount - a.bookingsCount || b.grossUsd - a.grossUsd
  );

  const payList = payments ?? [];
  const paid = payList.filter((p) => p.status === "paid");
  const grossVolume = paid.reduce((s, p) => s + Number(p.amount), 0);
  const netCommission = paid.reduce((s, p) => s + Number(p.platform_fee), 0);

  const providerCounts = { razorpay: 0, stripe: 0, sandbox: 0 };
  const revTrendMap = new Map<string, { gross: number; commission: number }>();
  const netByTeacher = new Map<string, number>();

  paid.forEach((p) => {
    if (p.provider === "razorpay") providerCounts.razorpay += Number(p.amount);
    else if (p.provider === "stripe") providerCounts.stripe += Number(p.amount);
    else providerCounts.sandbox += Number(p.amount);

    const month = new Date(p.created_at).toLocaleDateString("en-US", { month: "short" });
    const revRow = revTrendMap.get(month) ?? { gross: 0, commission: 0 };
    revRow.gross += Number(p.amount);
    revRow.commission += Number(p.platform_fee);
    revTrendMap.set(month, revRow);

    if (p.teacher_id) {
      netByTeacher.set(p.teacher_id, (netByTeacher.get(p.teacher_id) ?? 0) + Number(p.teacher_payout));
    }
  });

  const revenueTrendData = Array.from(revTrendMap.entries())
    .slice(-6)
    .map(([label, v]) => ({
      label,
      value: Math.round(v.gross),
      secondaryValue: Math.round(v.commission),
    }));

  const userGrowthMap = new Map<string, { students: number; teachers: number }>();
  (profiles ?? []).forEach((pr) => {
    const month = new Date(pr.created_at).toLocaleDateString("en-US", { month: "short" });
    const curr = userGrowthMap.get(month) ?? { students: 0, teachers: 0 };
    if (pr.role === "student") curr.students += 1;
    if (pr.role === "teacher") curr.teachers += 1;
    userGrowthMap.set(month, curr);
  });
  const userGrowthData = Array.from(userGrowthMap.entries())
    .slice(-6)
    .map(([label, v]) => ({ label, value: v.students, secondaryValue: v.teachers }));

  const paymentStatusCounts = {
    paid: payList.filter((p) => p.status === "paid").length,
    failed: payList.filter((p) => p.status === "failed").length,
    refunded: payList.filter((p) => p.status === "refunded" || p.status === "partially_refunded").length,
    pending: payList.filter((p) => p.status === "pending").length,
  };

  const totalPayouts = (payouts ?? [])
    .filter((po) => po.status === "paid")
    .reduce((s, po) => s + Number(po.amount), 0);

  const activeSubs = (subscriptions ?? []).filter((s) => s.status === "active");
  const subscriptionRevenue = activeSubs.reduce((s, sub) => s + Number(sub.amount_paid ?? 0), 0);

  const planNameById = new Map((plans ?? []).map((pl) => [pl.id, pl.name]));
  const subCountByName = new Map<string, number>();
  activeSubs.forEach((s) => {
    const label = planNameById.get(s.plan_id) || "Free";
    subCountByName.set(label, (subCountByName.get(label) ?? 0) + 1);
  });

  const monthBuckets = new Map<string, { bookings: number; gross: number }>();
  (bookings ?? []).forEach((b) => {
    const label = new Date(b.created_at).toLocaleDateString("en-US", { month: "short" });
    const curr = monthBuckets.get(label) ?? { bookings: 0, gross: 0 };
    curr.bookings += 1;
    curr.gross += Number(b.total_amount);
    monthBuckets.set(label, curr);
  });
  const bookingTrendData = Array.from(monthBuckets.entries())
    .slice(-6)
    .map(([label, v]) => ({ label, value: v.bookings, secondaryValue: Math.round(v.gross) }));

  const teacherPerformance = (teacherProfiles ?? [])
    .map((tp) => {
      const prof = tp.profiles as { full_name?: string } | null;
      return {
        id: tp.id,
        name: prof?.full_name || "Educator",
        verificationStatus: tp.verification_status,
        ratingAvg: Number(tp.rating_avg ?? 0),
        reviewCount: Number(tp.review_count ?? 0),
        completedSessions: Number(tp.total_sessions ?? 0),
        netRevenue: Number((netByTeacher.get(tp.id) ?? 0).toFixed(2)),
      };
    })
    .sort((a, b) => b.netRevenue - a.netRevenue || b.completedSessions - a.completedSessions);

  const spList = studentProfiles ?? [];
  const activeStudents = spList.filter(
    (s) => (s.profiles as { status?: string } | null)?.status === "active"
  ).length;
  const totalCompletedSessions = spList.reduce(
    (s, r) => s + Number(r.total_sessions_completed ?? 0),
    0
  );
  const totalLearningMinutes = spList.reduce(
    (s, r) => s + Number(r.total_learning_minutes ?? 0),
    0
  );
  const avgStreakDays =
    spList.length > 0
      ? spList.reduce((s, r) => s + Number(r.streak_days ?? 0), 0) / spList.length
      : 0;

  return (
    <AdminReportsClient
      studentCount={(profiles ?? []).filter((p) => p.role === "student").length}
      teacherCount={(profiles ?? []).filter((p) => p.role === "teacher").length}
      grossVolume={grossVolume}
      netCommission={netCommission}
      totalPayouts={totalPayouts}
      subscriptionRevenue={subscriptionRevenue}
      activeSubscriptionCount={activeSubs.length}
      providerCounts={providerCounts}
      paymentStatusCounts={paymentStatusCounts}
      planDistribution={[
        { label: "Free", value: subCountByName.get("Free") ?? 0, color: "#64748B" },
        { label: "Plus", value: subCountByName.get("Plus") ?? 0, color: "#2563EB" },
        { label: "Premium", value: subCountByName.get("Premium") ?? 0, color: "#7C3AED" },
      ]}
      bookingTrendData={bookingTrendData}
      userGrowthData={userGrowthData}
      revenueTrendData={revenueTrendData}
      byBookingStatus={byBookingStatus}
      popularSubjects={popularSubjects}
      teacherPerformance={teacherPerformance}
      studentEngagement={{
        activeStudents,
        totalCompletedSessions,
        totalLearningMinutes,
        avgStreakDays,
      }}
    />
  );
}
