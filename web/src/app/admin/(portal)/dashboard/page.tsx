import React from "react";
import Link from "next/link";
import { FieldPath } from "firebase-admin/firestore";
import {
  Activity,
  Award,
  CalendarCheck,
  CheckCircle2,
  Clock,
  DollarSign,
  GraduationCap,
  ShieldCheck,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listCollection } from "@/lib/firebase/serverStore";
import type {
  AuditLog,
  Booking,
  Complaint,
  Payment,
} from "@/types/database";
import { StatusBadge } from "@/components/StatusBadge";
import { DistributionDonutChart, MetricBarChart } from "@/components/Charts";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const paymentTrendStart = new Date(Date.now() - 183 * 24 * 60 * 60 * 1000).toISOString();
  const [
    totalStudentsSnapshot,
    totalTeachersSnapshot,
    adminCountSnapshot,
    activeUsersSnapshot,
    pendingTeacherApprovalsSnapshot,
    verifiedTeachersSnapshot,
    totalBookingsSnapshot,
    completedBookingsSnapshot,
    cancelledBookingsSnapshot,
    processedRefundsSnapshot,
    paidPayoutsSnapshot,
    queuedPayoutsSnapshot,
    completedBookingIdsSnapshot,
    paidPayoutContributionsSnapshot,
    trendPaymentSnapshot,
    recentBookings,
    auditData,
    recentComplaints,
  ] = await Promise.all([
    db.collection(COLLECTIONS.PROFILES).where("role", "==", "student").count().get(),
    db.collection(COLLECTIONS.PROFILES).where("role", "==", "teacher").count().get(),
    db.collection(COLLECTIONS.PROFILES).where("role", "==", "admin").count().get(),
    db.collection(COLLECTIONS.PROFILES).where("status", "==", "active").count().get(),
    db.collection(COLLECTIONS.TEACHER_PROFILES).where("verification_status", "in", ["pending", "under_review"]).count().get(),
    db.collection(COLLECTIONS.TEACHER_PROFILES).where("verification_status", "==", "approved").count().get(),
    db.collection(COLLECTIONS.BOOKINGS).count().get(),
    db.collection(COLLECTIONS.BOOKINGS).where("status", "==", "completed").count().get(),
    db.collection(COLLECTIONS.BOOKINGS).where("status", "==", "cancelled").count().get(),
    db.collection(COLLECTIONS.REFUNDS)
      .where("status", "==", "processed")
      .select("amount")
      .get(),
    db.collection(COLLECTIONS.PAYOUTS)
      .where("status", "==", "paid")
      .select("amount")
      .get(),
    db.collection(COLLECTIONS.PAYOUTS)
      .where("status", "in", ["pending", "processing"])
      .select("amount")
      .get(),
    db.collection(COLLECTIONS.BOOKINGS)
      .where("status", "==", "completed")
      .select(FieldPath.documentId())
      .get(),
    db.collection(COLLECTIONS.PAYMENTS)
      .where("status", "==", "paid")
      .select("booking_id", "teacher_payout", "amount", "platform_fee")
      .get(),
    db.collection(COLLECTIONS.PAYMENTS)
      .where("created_at", ">=", paymentTrendStart)
      .orderBy("created_at", "asc")
      .select("amount", "platform_fee", "status", "created_at")
      .get(),
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      sortField: "created_at",
      sortDir: "desc",
      limit: 4,
    }),
    listCollection<AuditLog>(db, COLLECTIONS.AUDIT_LOGS, {
      sortField: "created_at",
      sortDir: "desc",
      limit: 8,
    }),
    listCollection<Complaint>(db, COLLECTIONS.COMPLAINTS, {
      sortField: "created_at",
      sortDir: "desc",
      limit: 4,
    }),
  ]);

  const totalStudents = totalStudentsSnapshot.data().count;
  const totalTeachers = totalTeachersSnapshot.data().count;
  const adminCount = adminCountSnapshot.data().count;
  const activeUsers = activeUsersSnapshot.data().count;
  const pendingTeacherApprovals = pendingTeacherApprovalsSnapshot.data().count;
  const verifiedTeachers = verifiedTeachersSnapshot.data().count;
  const totalBookings = totalBookingsSnapshot.data().count;
  const completedBookings = completedBookingsSnapshot.data().count;
  const cancelledBookings = cancelledBookingsSnapshot.data().count;
  const sumAmounts = (documents: Array<{ get(field: string): unknown }>) =>
    documents.reduce((sum, document) => sum + Number(document.get("amount") || 0), 0);
  const processedRefunds = sumAmounts(processedRefundsSnapshot.docs);
  const paidPayouts = sumAmounts(paidPayoutsSnapshot.docs);
  const queuedPayouts = sumAmounts(queuedPayoutsSnapshot.docs);
  const { totalRevenue, totalCommissions } = paidPayoutContributionsSnapshot.docs.reduce(
    (totals, payment) => {
      const data = payment.data() as Pick<Payment, "amount" | "platform_fee">;
      totals.totalRevenue += Number(data.amount || 0);
      totals.totalCommissions += Number(data.platform_fee || 0);
      return totals;
    },
    { totalRevenue: 0, totalCommissions: 0 },
  );

  // Pending Payout Liability = Completed paid teacher net - processed refunds - already settled payouts
  const completedIds = new Set(completedBookingIdsSnapshot.docs.map((booking) => booking.id));
  const completedNet = paidPayoutContributionsSnapshot.docs.reduce((sum, payment) => {
    const data = payment.data() as Pick<Payment, "booking_id" | "teacher_payout">;
    return completedIds.has(data.booking_id) ? sum + Number(data.teacher_payout) : sum;
  }, 0);
  const pendingPayouts = Math.max(0, Number((completedNet - processedRefunds - paidPayouts).toFixed(2))) + queuedPayouts;

  const trendPayments = trendPaymentSnapshot.docs.map((payment) => payment.data() as Pick<Payment, "amount" | "platform_fee" | "status" | "created_at">);
  const revByMonth = new Map<string, { gross: number; fee: number }>();
  trendPayments.filter((payment) => payment.status === "paid").forEach((p) => {
    const label = new Date(p.created_at).toLocaleDateString("en-US", { month: "short" });
    const curr = revByMonth.get(label) ?? { gross: 0, fee: 0 };
    curr.gross += Number(p.amount);
    curr.fee += Number(p.platform_fee);
    revByMonth.set(label, curr);
  });
  const revSeries = Array.from(revByMonth.entries())
    .slice(-6)
    .map(([label, v]) => ({ label, value: Math.round(v.gross), secondaryValue: Math.round(v.fee) }));

  const recentActivities = [
    ...auditData.map((log) => ({
      id: `audit-${log.id}`,
      label: log.action,
      meta: `${log.entity_type} • ${log.actor_role || "system"}`,
      status: log.entity_type,
      createdAt: log.created_at,
    })),
    ...recentComplaints.map((c) => ({
      id: `comp-${c.id}`,
      label: `Complaint: ${c.subject}`,
      meta: "Support & Safety",
      status: c.status,
      createdAt: c.created_at,
    })),
    ...recentBookings.map((b) => ({
      id: `bk-${b.id}`,
      label: `Booking ${b.booking_ref || b.id.slice(0, 8)}`,
      meta: `₹${Number(b.total_amount).toFixed(2)} session`,
      status: b.status,
      createdAt: b.created_at,
    })),
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Admin Command Center</h1>
          <p className="text-sm text-slate-500">
            Real-time marketplace metrics, teacher approvals, booking lifecycle, revenue, and payouts.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/verification"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
          >
            Review Approvals ({pendingTeacherApprovals})
          </Link>
          <Link
            href="/admin/reports"
            className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800"
          >
            Analytics &amp; Exports
          </Link>
        </div>
      </div>

      {/* Requested 10 Core Admin KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Total Students", value: totalStudents, href: "/admin/students", icon: GraduationCap, color: "bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-cyan-400" },
          { label: "Total Teachers", value: totalTeachers, href: "/admin/teachers", icon: Users, color: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300" },
          { label: "Pending Approvals", value: pendingTeacherApprovals, href: "/admin/verification", icon: Clock, color: "bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-300" },
          { label: "Verified Teachers", value: verifiedTeachers, href: "/admin/verification", icon: Award, color: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300" },
          { label: "Active Users", value: activeUsers, href: "/admin/users", icon: ShieldCheck, color: "bg-cyan-50 text-cyan-600 dark:bg-cyan-950 dark:text-cyan-300" },
          { label: "Total Bookings", value: totalBookings, href: "/admin/bookings", icon: CalendarCheck, color: "bg-purple-50 text-purple-600 dark:bg-purple-950 dark:text-purple-300" },
          { label: "Completed Bookings", value: completedBookings, href: "/admin/bookings", icon: CheckCircle2, color: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300" },
          { label: "Cancelled Bookings", value: cancelledBookings, href: "/admin/bookings", icon: XCircle, color: "bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-300" },
          { label: "Platform Revenue", value: `₹${totalRevenue.toFixed(2)}`, sub: `₹${totalCommissions.toFixed(2)} commission`, href: "/admin/payments", icon: DollarSign, color: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-cyan-300" },
          { label: "Pending Payouts", value: `₹${pendingPayouts.toFixed(2)}`, href: "/admin/payments", icon: Wallet, color: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300" },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.href}
              className="rounded-2xl border border-blue-100 bg-white p-4 shadow-sm transition hover:border-blue-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              <div className={`mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl ${card.color}`}>
                <Icon className="h-4 w-4" />
              </div>
              <div className="text-xl font-extrabold">{card.value}</div>
              <div className="text-xs font-medium text-slate-500">{card.label}</div>
              {card.sub && <div className="mt-0.5 text-[11px] text-emerald-600">{card.sub}</div>}
            </Link>
          );
        })}
      </div>

      {/* Platform Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <MetricBarChart
          title="Revenue & Platform Commission Trend"
          subtitle="Paid marketplace volume vs earned platform commission"
          data={revSeries}
          primaryLabel="Gross Volume"
          secondaryLabel="Commission"
          valuePrefix="₹"
        />
        <DistributionDonutChart
          title="Platform Population & Verification"
          subtitle="Students, verified vs pending teachers, and administrators"
          segments={[
            { label: "Students", value: totalStudents, color: "#2563EB" },
            { label: "Verified Teachers", value: verifiedTeachers, color: "#10B981" },
            { label: "Pending Teachers", value: pendingTeacherApprovals, color: "#F59E0B" },
            { label: "Admins", value: adminCount, color: "#7C3AED" },
          ]}
        />
      </div>

      {/* Recent Activities Timeline */}
      <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Activity className="h-4 w-4 text-blue-600" /> Recent Platform Activities
          </h2>
          <Link href="/admin/audit-logs" className="text-xs font-semibold text-blue-600 hover:underline">
            Full Audit Log →
          </Link>
        </div>
        <div className="space-y-2.5">
          {recentActivities.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F0F7FF] px-4 py-2.5 text-xs dark:bg-slate-950"
            >
              <div>
                <strong className="font-mono">{item.label}</strong>{" "}
                <span className="text-slate-500">• {item.meta}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">
                  {new Date(item.createdAt).toLocaleString()}
                </span>
                <StatusBadge status={item.status} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
