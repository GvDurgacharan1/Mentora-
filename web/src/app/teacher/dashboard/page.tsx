import React from "react";
import Link from "next/link";
import { AlertTriangle, CalendarCheck, DollarSign, ShieldCheck, Star, Users, Video } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocById, hydrateBookings, listCollection } from "@/lib/firebase/serverStore";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import { DistributionDonutChart, MetricBarChart } from "@/components/Charts";
import type { Booking, Payment, TeacherProfile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherDashboardPage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [tp, rawBookings, payments, cData] = await Promise.all([
    getDocById<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, profile.id),
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
      sortField: "start_at",
      sortDir: "asc",
    }),
    listCollection<Payment>(db, COLLECTIONS.PAYMENTS, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "asc",
    }),
    listCollection<{ id: string; title: string; scheduled_start: string; status: string }>(
      db,
      COLLECTIONS.CLASSES,
      {
        filters: [
          { field: "teacher_id", op: "==", value: profile.id },
          { field: "status", op: "in", value: ["scheduled", "live"] },
        ],
        limit: 3,
      }
    ),
  ]);

  const paidPayments = payments.filter((p) => p.status === "paid");
  const pendingRequests = rawBookings.filter((b) => ["pending", "rescheduled"].includes(b.status));
  const displayPendingRequests = await hydrateBookings(db, pendingRequests.slice(0, 3), { includeEvents: false });
  const netEarnings = paidPayments.reduce((sum, p) => sum + Number(p.teacher_payout), 0);
  const uniqueStudents = new Set(rawBookings.map((b) => b.student_id)).size;

  const monthlyMap = new Map<string, { gross: number; net: number }>();
  paidPayments.forEach((p) => {
    const label = new Date(p.created_at).toLocaleDateString("en-US", { month: "short" });
    const curr = monthlyMap.get(label) ?? { gross: 0, net: 0 };
    curr.gross += Number(p.amount);
    curr.net += Number(p.teacher_payout);
    monthlyMap.set(label, curr);
  });
  const revenueSeries = Array.from(monthlyMap.entries())
    .slice(-6)
    .map(([label, vals]) => ({
      label,
      value: Math.round(vals.net),
      secondaryValue: Math.round(vals.gross - vals.net),
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Educator Dashboard</h1>
          <p className="text-sm text-slate-500">
            Concise performance summary. Manage details under Requests, Classes, Materials, and Earnings.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={tp?.verification_status || "pending"} />
          <Link href="/teacher/availability" className="rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-800">
            Manage Availability
          </Link>
        </div>
      </div>

      {tp && tp.verification_status === "rejected" && (
        <div className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 font-extrabold">
              <AlertTriangle className="h-5 w-5 text-red-600" />
              <span>Educator Application Returned — Action Required</span>
            </div>
            <Link href="/teacher/profile" className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700">
              Fix Details &amp; Resubmit
            </Link>
          </div>
          <p className="text-xs leading-relaxed">
            <strong>Reviewer Feedback:</strong>{" "}
            {tp.rejection_reason || tp.verification_notes || "Please review your qualification documents and professional bio, then resubmit for verification."}
          </p>
        </div>
      )}

      {tp && (tp.verification_status === "pending" || tp.verification_status === "under_review") && (
        <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 font-extrabold">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              <span>Verification In Progress ({tp.verification_status.replace("_", " ")})</span>
            </div>
            <Link href="/teacher/profile" className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700">
              Manage Credentials
            </Link>
          </div>
          <div className="grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-xl bg-white/80 p-2.5 font-semibold text-emerald-700 dark:bg-slate-900/60 dark:text-emerald-300">
              1. Profile &amp; Docs Submitted ✓
            </div>
            <div className="rounded-xl bg-white/80 p-2.5 font-semibold text-amber-700 dark:bg-slate-900/60 dark:text-amber-300">
              2. Admin Verification Review (Active)
            </div>
            <div className="rounded-xl bg-white/50 p-2.5 text-slate-500 dark:bg-slate-900/30 dark:text-slate-400">
              3. Verified Discovery Live (Locked until approval)
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Pending Requests", value: pendingRequests.length, icon: CalendarCheck, color: "bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-300" },
          { label: "Net Earnings", value: `₹${netEarnings.toFixed(2)}`, icon: DollarSign, color: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300" },
          { label: "Active Students", value: uniqueStudents, icon: Users, color: "bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-cyan-400" },
          { label: "Average Rating", value: `${Number(tp?.rating_avg ?? 0).toFixed(1)} ★`, icon: Star, color: "bg-purple-50 text-purple-600 dark:bg-purple-950 dark:text-purple-300" },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
              <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${stat.color}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="text-2xl font-extrabold">{stat.value}</div>
              <div className="text-xs text-slate-500">{stat.label}</div>
            </div>
          );
        })}
      </div>

      {/* Summary Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <MetricBarChart
          title="Net Payout vs Platform Fee"
          subtitle="Monthly paid session revenue breakdown"
          data={revenueSeries}
          primaryLabel="Net Earnings"
          secondaryLabel="Platform Fee"
          valuePrefix="₹"
        />
        <DistributionDonutChart
          title="Appointment Pipeline"
          subtitle="Breakdown across student booking states"
          segments={[
            { label: "Pending", value: pendingRequests.length, color: "#F59E0B" },
            { label: "Confirmed", value: rawBookings.filter((b) => b.status === "confirmed").length, color: "#2563EB" },
            { label: "Completed", value: rawBookings.filter((b) => b.status === "completed").length, color: "#10B981" },
            { label: "Cancelled", value: rawBookings.filter((b) => ["cancelled", "rejected"].includes(b.status)).length, color: "#EF4444" },
          ]}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold">Incoming Requests</h2>
            <Link href="/teacher/requests" className="text-xs font-semibold text-blue-600 hover:underline">Manage all →</Link>
          </div>
          {pendingRequests.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="No pending requests" description="New student booking requests appear here for your approval." />
          ) : (
            <div className="space-y-3">
              {displayPendingRequests.map((b) => (
                <div key={b.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3.5 dark:border-slate-800">
                  <div>
                    <div className="text-sm font-bold">{b.student?.full_name || "Student"} — {b.subjects?.name}</div>
                    <div className="text-xs text-slate-500">{new Date(b.start_at).toLocaleString()} • Net ₹{Number(b.teacher_net_amount).toFixed(2)}</div>
                  </div>
                  <Link href="/teacher/requests" className="rounded-xl bg-blue-700 px-3 py-1.5 text-xs font-bold text-white">Review</Link>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold">Upcoming Classes</h2>
            <Link href="/teacher/classes" className="text-xs font-semibold text-blue-600 hover:underline">All classes →</Link>
          </div>
          {!cData || cData.length === 0 ? (
            <EmptyState icon={Video} title="No classes scheduled" description="Confirming a student booking creates a live classroom automatically." />
          ) : (
            <div className="space-y-3">
              {cData.map((cls) => (
                <div key={cls.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3.5 dark:border-slate-800">
                  <div>
                    <div className="text-sm font-bold">{cls.title}</div>
                    <div className="text-xs text-slate-500">{new Date(cls.scheduled_start).toLocaleString()}</div>
                  </div>
                  <Link href={`/teacher/classes/${cls.id}`} className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">
                    Launch
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
