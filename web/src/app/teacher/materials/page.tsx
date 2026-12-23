import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocsMapByIds, listCollection } from "@/lib/firebase/serverStore";
import { TeacherMaterialsClient } from "./TeacherMaterialsClient";
import type { LearningMaterial, Subject } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherMaterialsPage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [subj, rawMats] = await Promise.all([
    listCollection<Subject>(db, COLLECTIONS.SUBJECTS, {
      filters: [{ field: "is_active", op: "==", value: true }],
      sortField: "display_order",
      sortDir: "asc",
    }),
    listCollection<LearningMaterial>(db, COLLECTIONS.LEARNING_MATERIALS, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "desc",
    }),
  ]);

  const subMap = await getDocsMapByIds<Subject>(
    db,
    COLLECTIONS.SUBJECTS,
    rawMats.map((m) => m.subject_id)
  );
  const mats = rawMats.map((m) => ({ ...m, subjects: subMap[m.subject_id] }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Learning Materials</h1>
        <p className="text-sm text-slate-500">Securely upload syllabus packets, slides, and worksheets for your students.</p>
      </div>
      <TeacherMaterialsClient
        teacherId={profile.id}
        subjects={subj}
        initialMaterials={mats}
      />
    </div>
  );
}
