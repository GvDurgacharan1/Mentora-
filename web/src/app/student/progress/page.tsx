import React from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocsMapByIds, listByFieldValues, listCollection } from "@/lib/firebase/serverStore";
import { StudentProgressClient } from "./StudentProgressClient";
import type { Assignment, Booking, LearningMaterial, Subject, Submission } from "@/types/database";
import { getStudentLearningMetrics } from "@/lib/student/learningMetrics";

export const dynamic = "force-dynamic";

export default async function StudentProgressPage() {
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [learningMetrics, studentBookings] = await Promise.all([
    getStudentLearningMetrics(db, profile.id),
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [{ field: "student_id", op: "==", value: profile.id }],
      limit: 500,
    }),
  ]);

  const enrolledTeacherIds = Array.from(new Set(
    studentBookings
      .filter((booking) => ["confirmed", "completed"].includes(booking.status))
      .map((booking) => booking.teacher_id)
  ));

  const [rawMats, rawAssigns, subData] = await Promise.all([
    listByFieldValues<LearningMaterial>(db, COLLECTIONS.LEARNING_MATERIALS, "teacher_id", enrolledTeacherIds),
    listByFieldValues<Assignment>(db, COLLECTIONS.ASSIGNMENTS, "teacher_id", enrolledTeacherIds),
    listCollection<Submission>(db, COLLECTIONS.ASSIGNMENT_SUBMISSIONS, {
      filters: [{ field: "student_id", op: "==", value: profile.id }],
    }),
  ]);

  const materials = rawMats
    .filter((material) => material.visibility !== "private")
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 100);
  const assignments = rawAssigns
    .filter((assignment) =>
      assignment.status === "published" &&
      (assignment.student_id === profile.id || assignment.student_id == null)
    )
    .sort((a, b) => a.due_at.localeCompare(b.due_at))
    .slice(0, 100);

  const subMap = await getDocsMapByIds<Subject>(db, COLLECTIONS.SUBJECTS, [
    ...materials.map((m) => m.subject_id),
    ...assignments.map((a) => a.subject_id),
  ]);

  const materialsWithSubjects = materials.map((m) => ({ ...m, subjects: subMap[m.subject_id] }));
  const assignmentsWithSubjects = assignments.map((a) => ({ ...a, subjects: subMap[a.subject_id] }));

  const attendanceRate = learningMetrics.attendanceRate;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Learning Progress</h1>
          <p className="text-sm text-slate-500">Attendance metrics, study hours, materials, and graded coursework.</p>
        </div>
        <Link
          href="/student/ai?tab=post-class"
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 px-4 py-2 text-xs font-bold text-white"
        >
          <Sparkles className="h-3.5 w-3.5" /> Review Notes with MENTORA AI
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Completed Sessions</div>
          <div className="mt-1 text-2xl font-extrabold">{learningMetrics.completedSessions}</div>
        </div>
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Total Learning Minutes</div>
          <div className="mt-1 text-2xl font-extrabold">{learningMetrics.totalLearningMinutes} mins</div>
        </div>
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Attendance Rate</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600">{attendanceRate}%</div>
        </div>
      </div>

      <StudentProgressClient
        studentId={profile.id}
        materials={materialsWithSubjects}
        assignments={assignmentsWithSubjects}
        initialSubmissions={subData}
      />
    </div>
  );
}
