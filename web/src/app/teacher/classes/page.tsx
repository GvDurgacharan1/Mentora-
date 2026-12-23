import React from "react";
import Link from "next/link";
import { Upload, Video } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateClasses, listCollection } from "@/lib/firebase/serverStore";
import { formatDateTimeInZone } from "@/lib/booking/slots";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import type { AttendanceRecord, OnlineClass } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherClassesPage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawClasses, attRows] = await Promise.all([
    listCollection<OnlineClass>(db, COLLECTIONS.CLASSES, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
      sortField: "scheduled_start",
      sortDir: "desc",
    }),
    listCollection<AttendanceRecord>(db, COLLECTIONS.ATTENDANCE, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
    }),
  ]);

  const hydratedClasses = await hydrateClasses(db, rawClasses);
  const groupedClasses = new Map<string, OnlineClass & { group_student_count: number }>();
  for (const cls of hydratedClasses) {
    const key = cls.group_session_id || cls.id;
    const current = groupedClasses.get(key);
    if (!current) {
      groupedClasses.set(key, { ...cls, group_student_count: 1 });
      continue;
    }
    current.group_student_count += 1;
    const priority = (status: string) => status === "live" ? 3 : status === "scheduled" ? 2 : status === "ended" ? 1 : 0;
    if (priority(cls.status) > priority(current.status)) {
      groupedClasses.set(key, { ...cls, group_student_count: current.group_student_count });
    }
  }
  const classes = [...groupedClasses.values()];
  const attMap: Record<string, AttendanceRecord> = {};
  attRows.forEach((a) => {
    attMap[a.class_id] = a;
  });

  const upcoming = classes.filter((c) => c.status === "scheduled" || c.status === "live");
  const past = classes.filter((c) => c.status === "ended" || c.status === "cancelled");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Class Management</h1>
          <p className="text-sm text-slate-500">
            Start/end live classes, mark student attendance, upload study materials, and record feedback notes.
          </p>
        </div>
        <Link
          href="/teacher/materials"
          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-4 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-cyan-300"
        >
          <Upload className="h-4 w-4" /> Manage Materials Library
        </Link>
      </div>

      {classes.length === 0 ? (
        <EmptyState
          icon={Video}
          title="No classes yet"
          description="Accept booking requests to generate live classrooms."
        />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-base font-extrabold">Upcoming &amp; Live Classes ({upcoming.length})</h2>
            {upcoming.length === 0 ? (
              <p className="text-xs text-slate-500">No upcoming classes scheduled.</p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {upcoming.map((cls) => (
                  <div
                    key={cls.id}
                    className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold">{cls.title}</h3>
                        <p className="text-xs text-slate-500">
                          {cls.group_session_id
                            ? `Group class • ${cls.group_student_count} student${cls.group_student_count === 1 ? "" : "s"}`
                            : `Student: ${cls.student?.full_name || "Learner"}`} •{" "}
                          {formatDateTimeInZone(cls.scheduled_start, profile.timezone)}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-slate-400">
                          Room: {cls.room_code}
                          {cls.bookings?.booking_ref ? ` • Ref ${cls.bookings.booking_ref}` : ""}
                        </p>
                      </div>
                      <StatusBadge status={cls.status} />
                    </div>
                    <div className="mt-4 flex gap-2">
                      <Link
                        href={`/teacher/classes/${cls.id}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 px-4 py-2 text-xs font-bold text-white hover:opacity-95"
                      >
                        <Video className="h-3.5 w-3.5" />
                        {cls.status === "live" ? "Re-enter Live Class" : "Start & Manage Class"}
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-extrabold">Past Sessions, Attendance &amp; Notes ({past.length})</h2>
            {past.length === 0 ? (
              <p className="text-xs text-slate-500">Ended sessions and attendance records appear here.</p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {past.map((cls) => {
                  const att = attMap[cls.id];
                  return (
                    <div
                      key={cls.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold">{cls.title}</h3>
                          <p className="text-xs text-slate-500">
                            {cls.group_session_id
                              ? `Group class • ${cls.group_student_count} students`
                              : cls.student?.full_name || "Student"} •{" "}
                            {formatDateTimeInZone(cls.scheduled_start, profile.timezone)}
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          {att && <StatusBadge status={att.status} />}
                          <StatusBadge status={cls.status} />
                        </div>
                      </div>
                      {cls.session_summary && (
                        <p className="mt-3 rounded-xl bg-[#F0F7FF] p-3 text-xs text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                          {cls.session_summary}
                        </p>
                      )}
                      <div className="mt-3">
                        <Link
                          href={`/teacher/classes/${cls.id}`}
                          className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
                        >
                          Manage Notes &amp; Files
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
