import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listCollection } from "@/lib/firebase/serverStore";
import { TeacherSubjectsClient } from "./TeacherSubjectsClient";
import type { Subject, TeacherSubject } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherSubjectsPage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [allSubj, rawTs] = await Promise.all([
    listCollection<Subject>(db, COLLECTIONS.SUBJECTS, {
      filters: [{ field: "is_active", op: "==", value: true }],
      sortField: "display_order",
      sortDir: "asc",
    }),
    listCollection<TeacherSubject>(db, COLLECTIONS.TEACHER_SUBJECTS, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
    }),
  ]);

  const subMap = Object.fromEntries(allSubj.map((s) => [s.id, s]));
  const tsData = rawTs.map((ts) => ({ ...ts, subjects: subMap[ts.subject_id] }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">My Teaching Subjects</h1>
        <p className="text-sm text-slate-500">Define subject-specific hourly rates and proficiency levels.</p>
      </div>
      <TeacherSubjectsClient
        teacherId={profile.id}
        allSubjects={allSubj}
        initialTeacherSubjects={tsData}
      />
    </div>
  );
}
