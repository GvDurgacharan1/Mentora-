import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocsMapByIds, listCollection } from "@/lib/firebase/serverStore";
import { TeacherAssignmentsClient } from "./TeacherAssignmentsClient";
import type { Assignment, Profile, Subject, Submission } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherAssignmentsPage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [subj, rawAssigns, allSubs] = await Promise.all([
    listCollection<Subject>(db, COLLECTIONS.SUBJECTS, {
      filters: [{ field: "is_active", op: "==", value: true }],
      sortField: "display_order",
      sortDir: "asc",
    }),
    listCollection<Assignment>(db, COLLECTIONS.ASSIGNMENTS, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
      sortField: "due_at",
      sortDir: "asc",
    }),
    listCollection<Submission>(db, COLLECTIONS.ASSIGNMENT_SUBMISSIONS, {
      sortField: "submitted_at",
      sortDir: "desc",
    }),
  ]);

  const subMap = Object.fromEntries(subj.map((s) => [s.id, s]));
  const assigns = rawAssigns.map((a) => ({ ...a, subjects: subMap[a.subject_id] }));
  const assignMap = Object.fromEntries(assigns.map((a) => [a.id, a]));

  const teacherSubsRaw = allSubs.filter((s) => Boolean(assignMap[s.assignment_id]));
  const studentProfiles = await getDocsMapByIds<Profile>(
    db,
    COLLECTIONS.PROFILES,
    teacherSubsRaw.map((s) => s.student_id)
  );

  const teacherSubs = teacherSubsRaw.map((s) => ({
    ...s,
    student: studentProfiles[s.student_id]
      ? { full_name: studentProfiles[s.student_id].full_name }
      : undefined,
    assignment: assignMap[s.assignment_id]
      ? { title: assignMap[s.assignment_id].title, teacher_id: profile.id }
      : undefined,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Assignments &amp; Grading</h1>
        <p className="text-sm text-slate-500">Create homework tasks, review uploaded submissions, and publish scores.</p>
      </div>
      <TeacherAssignmentsClient
        teacherId={profile.id}
        subjects={subj}
        initialAssignments={assigns}
        initialSubmissions={teacherSubs}
      />
    </div>
  );
}
