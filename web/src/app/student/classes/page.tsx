import React from "react";
import Link from "next/link";
import { BookOpen, CheckCircle2, FileText, Video } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocsMapByIds, hydrateClasses, listCollection } from "@/lib/firebase/serverStore";
import { formatDateTimeInZone } from "@/lib/booking/slots";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import type { AttendanceRecord, LearningMaterial, OnlineClass, Subject } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentClassesPage() {
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawClasses, attRows, rawMaterials] = await Promise.all([
    listCollection<OnlineClass>(db, COLLECTIONS.CLASSES, {
      filters: [{ field: "student_id", op: "==", value: profile.id }],
      sortField: "scheduled_start",
      sortDir: "desc",
    }),
    listCollection<AttendanceRecord>(db, COLLECTIONS.ATTENDANCE, {
      filters: [{ field: "student_id", op: "==", value: profile.id }],
    }),
    listCollection<LearningMaterial>(db, COLLECTIONS.LEARNING_MATERIALS, {
      sortField: "created_at",
      sortDir: "desc",
      limit: 8,
    }),
  ]);

  const [classes, subMap] = await Promise.all([
    hydrateClasses(db, rawClasses),
    getDocsMapByIds<Subject>(
      db,
      COLLECTIONS.SUBJECTS,
      rawMaterials.map((m) => m.subject_id)
    ),
  ]);
  const attendanceMap: Record<string, AttendanceRecord> = {};
  attRows.forEach((a) => {
    attendanceMap[a.class_id] = a;
  });
  const materials = rawMaterials.map((m) => ({ ...m, subjects: subMap[m.subject_id] }));

  const upcoming = classes.filter((c) => c.status === "scheduled" || c.status === "live");
  const completed = classes.filter((c) => c.status === "ended" || c.status === "cancelled");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">My Online Classes &amp; Resources</h1>
          <p className="text-sm text-slate-500">
            Join scheduled live classrooms, download study materials, and review completed session feedback.
          </p>
        </div>
        <Link
          href="/student/progress"
          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-4 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-cyan-300"
        >
          <BookOpen className="h-4 w-4" /> All Materials &amp; Assignments
        </Link>
      </div>

      {classes.length === 0 ? (
        <EmptyState
          icon={Video}
          title="No classes scheduled yet"
          description="Live video classrooms appear here as soon as a teacher confirms your booking."
        />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-base font-extrabold">Upcoming &amp; Live Classes ({upcoming.length})</h2>
            {upcoming.length === 0 ? (
              <p className="text-xs text-slate-500">No upcoming live classes queued right now.</p>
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
                        <p className="mt-0.5 text-xs text-slate-500">
                          Educator: {cls.teacher?.full_name || "Teacher"} •{" "}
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
                        href={`/student/classes/${cls.id}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 px-4 py-2 text-xs font-bold text-white hover:opacity-95"
                      >
                        <Video className="h-3.5 w-3.5" />
                        {cls.status === "live" ? "Join Live Class Now" : "Open Classroom"}
                      </Link>
                      <Link
                        href="/student/messages"
                        className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
                      >
                        Chat Teacher
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-base font-extrabold">Completed Sessions &amp; Teacher Feedback ({completed.length})</h2>
            {completed.length === 0 ? (
              <p className="text-xs text-slate-500">Completed classes with attendance and feedback will appear here.</p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {completed.map((cls) => {
                  const att = attendanceMap[cls.id];
                  return (
                    <div
                      key={cls.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold">{cls.title}</h3>
                          <p className="text-xs text-slate-500">
                            {cls.teacher?.full_name || "Teacher"} •{" "}
                            {formatDateTimeInZone(cls.scheduled_start, profile.timezone)}
                          </p>
                        </div>
                        <div className="flex gap-1.5">
                          {att && <StatusBadge status={att.status} />}
                          <StatusBadge status={cls.status} />
                        </div>
                      </div>

                      <div className="mt-3 rounded-xl bg-[#F0F7FF] p-3 text-xs text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                        <div className="mb-1 flex items-center gap-1 font-bold text-blue-700 dark:text-cyan-400">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Teacher Feedback &amp; Summary
                        </div>
                        {cls.session_summary || "Session completed."}
                      </div>

                      <div className="mt-3 flex gap-2">
                        <Link
                          href={`/student/classes/${cls.id}`}
                          className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
                        >
                          View Record &amp; Files
                        </Link>
                        {cls.status === "ended" && (
                          <Link
                            href="/student/reviews"
                            className="rounded-xl bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                          >
                            Rate Session
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {materials.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-extrabold">Recent Learning Resources ({materials.length})</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {materials.map((m) => (
                  <Link
                    key={m.id}
                    href="/student/progress"
                    className="flex items-start gap-2.5 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold">{m.title}</div>
                      <div className="truncate text-[11px] text-slate-500">{m.subjects?.name || m.file_name}</div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
