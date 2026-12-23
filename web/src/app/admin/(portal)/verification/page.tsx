import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateTeachers, listCollection } from "@/lib/firebase/serverStore";
import { AdminVerificationClient } from "./AdminVerificationClient";
import type { Qualification, TeacherProfile, TeacherVerificationHistory } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminVerificationPage() {
  await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawTeachers, qData, hData] = await Promise.all([
    listCollection<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, {
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<Qualification>(db, COLLECTIONS.TEACHER_QUALIFICATIONS, {
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<TeacherVerificationHistory>(db, COLLECTIONS.TEACHER_VERIFICATION_HISTORY, {
      sortField: "created_at",
      sortDir: "desc",
    }),
  ]);

  const teachers = await hydrateTeachers(db, rawTeachers);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Teacher Credential Verification</h1>
        <p className="text-sm text-slate-500">
          Inspect private credential documents securely, approve or reject applications, request additional documents, and audit verification history.
        </p>
      </div>
      <AdminVerificationClient
        initialTeachers={teachers}
        initialQualifications={qData}
        initialHistory={hData}
      />
    </div>
  );
}
