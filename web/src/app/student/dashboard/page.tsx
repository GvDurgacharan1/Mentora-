import React from "react";
import Link from "next/link";
import { BookOpen, CalendarCheck, CheckCircle2, Clock, Megaphone, Search, TrendingUp, Video } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocById, hydrateBookings, listCollection } from "@/lib/firebase/serverStore";
import { getStudentLearningMetrics } from "@/lib/student/learningMetrics";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import { DistributionDonutChart, MetricBarChart } from "@/components/Charts";
import type { Booking, StudentProfile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentDashboardPage() {
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [sp, rawBookings, classesData, allAnnouncements, learningMetrics] = await Promise.all([
    getDocById<StudentProfile>(db, COLLECTIONS.STUDENT_PROFILES, profile.id),
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [{ field: "student_id", op: "==", value: profile.id }],
      sortField: "start_at",
      sortDir: "asc",
    }),
    listCollection<{ id: string; booking_id: string; scheduled_start: string; status: string; title: string }>(
      db,
      COLLECTIONS.CLASSES,
      {
        filters: [
          { field: "student_id", op: "==", value: profile.id },
          { field: "status", op: "in", value: ["scheduled", "live"] },
        ],
        sortField: "scheduled_start",
        sortDir: "asc",
        limit: 3,
      }
    ),
    listCollection<{ id: string; title: string; body: string; target_role: string; is_published: boolean; published_at?: string; created_at?: string }>(
      db,
      COLLECTIONS.ANNOUNCEMENTS,
      {
        filters: [
          { field: "is_published", op: "==", value: true },
          { field: "target_role", op: "in", value: ["all", "student"] },
        ],
        limit: 20,
      }
    ),
    getStudentLearningMetrics(db, profile.id),
  ]);

  const announcementsData = allAnnouncements
    .filter((a) => ["all", "student"].includes(a.target_role))
    .sort((a, b) => String(b.published_at || b.created_at || "").localeCompare(String(a.published_at || a.created_at || "")))
    .slice(0, 2);
  const upcomingBookings = rawBookings.filter((b) => ["pending", "confirmed", "rescheduled"].includes(b.status));
  const displayUpcomingBookings = await hydrateBookings(db, upcomingBookings.slice(0, 3), { includeEvents: false });
  const completedCount = learningMetrics.completedSessions;
  const learningHours = (learningMetrics.totalLearningMinutes / 60).toFixed(1);

  const weekdayOrder = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const weekdayMap = new Map<string, number>(weekdayOrder.map((d) => [d, 0]));
  rawBookings.forEach((b) => {
    const day = new Date(b.start_at).toLocaleDateString("en-US", { weekday: "short" });
    if (weekdayMap.has(day)) weekdayMap.set(day, (weekdayMap.get(day) ?? 0) + 1);
  });
  const activitySeries = weekdayOrder.map((label) => ({ label, value: weekdayMap.get(label) ?? 0 }));

  const confirmedCnt = rawBookings.filter((b) => b.status === "confirmed").length;
  const pendingCnt = rawBookings.filter((b) => ["pending", "rescheduled"].includes(b.status)).length;
  const cancelledCnt = rawBookings.filter((b) => ["cancelled", "rejected"].includes(b.status)).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            Welcome back, {profile.full_name || "Learner"}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            High-level learning summary. Open Bookings, Classes, or Learning Progress for full records.
          </p>
        </div>
        <Link
          href="/student/find-teachers"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
        >
          <Search className="h-4 w-4" /> Find Verified Teachers
        </Link>
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Upcoming Bookings", value: upcomingBookings.length, icon: CalendarCheck, color: "text-blue-600 bg-blue-50 dark:bg-blue-950 dark:text-cyan-400" },
          { label: "Completed Sessions", value: completedCount, icon: CheckCircle2, color: "text-emerald-600 bg-emerald-50 dark:bg-emerald-950 dark:text-emerald-300" },
          { label: "Learning Hours", value: `${learningHours}h`, icon: Clock, color: "text-purple-600 bg-purple-50 dark:bg-purple-950 dark:text-purple-300" },
          { label: "Learning Streak", value: `${sp?.streak_days ?? 0} days`, icon: TrendingUp, color: "text-cyan-600 bg-cyan-50 dark:bg-cyan-950 dark:text-cyan-300" },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
              <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${stat.color}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="text-2xl font-extrabold">{stat.value}</div>
              <div className="text-xs font-medium text-slate-500">{stat.label}</div>
            </div>
          );
        })}
      </div>

      {/* Summary Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <MetricBarChart
          title="Weekly Session Cadence"
          subtitle="Sessions scheduled across days of the week"
          data={activitySeries}
          primaryLabel="Sessions"
        />
        <DistributionDonutChart
          title="Booking Status Overview"
          subtitle="Summary across your tutoring reservations"
          segments={[
            { label: "Confirmed", value: confirmedCnt, color: "#2563EB" },
            { label: "Completed", value: completedCount, color: "#10B981" },
            { label: "Pending", value: pendingCnt, color: "#F59E0B" },
            { label: "Cancelled", value: cancelledCnt, color: "#EF4444" },
          ]}
        />
      </div>

      {announcementsData && announcementsData.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900 dark:bg-blue-950/30">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-cyan-300">
            <Megaphone className="h-4 w-4" /> Platform Announcements
          </div>
          {announcementsData.map((a) => (
            <div key={a.id} className="text-xs text-slate-700 dark:text-slate-300">
              <strong>{a.title}:</strong> {a.body}
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold">Next Sessions</h2>
            <Link href="/student/bookings" className="text-xs font-semibold text-blue-600 hover:underline">
              All bookings →
            </Link>
          </div>
          {upcomingBookings.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No sessions booked yet"
              description="Explore verified teachers and reserve a time slot to get started."
            />
          ) : (
            <div className="space-y-3">
              {displayUpcomingBookings.map((b) => (
                <div key={b.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3.5 dark:border-slate-800">
                  <div>
                    <div className="text-sm font-bold">{b.subjects?.name || "Tutoring Session"}</div>
                    <div className="text-xs text-slate-500">
                      with {b.teacher?.full_name || "Teacher"} • {new Date(b.start_at).toLocaleString()}
                    </div>
                  </div>
                  <StatusBadge status={b.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold">Ready Classrooms</h2>
            <Link href="/student/classes" className="text-xs font-semibold text-blue-600 hover:underline">
              All classes →
            </Link>
          </div>
          {!classesData || classesData.length === 0 ? (
            <EmptyState
              icon={Video}
              title="No active classrooms"
              description="Confirmed bookings automatically generate your live classroom room."
            />
          ) : (
            <div className="space-y-3">
              {classesData.map((cls) => (
                <div key={cls.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3.5 dark:border-slate-800">
                  <div>
                    <div className="text-sm font-bold">{cls.title}</div>
                    <div className="text-xs text-slate-500">{new Date(cls.scheduled_start).toLocaleString()}</div>
                  </div>
                  <Link
                    href={`/student/classes/${cls.id}`}
                    className="rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800"
                  >
                    Join Room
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
