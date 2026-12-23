import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocById, listCollection } from "@/lib/firebase/serverStore";
import { TeacherProfileClient } from "./TeacherProfileClient";
import type { Qualification, TeacherProfile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherProfilePage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [tpData, quals] = await Promise.all([
    getDocById<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, profile.id),
    listCollection<Qualification>(db, COLLECTIONS.TEACHER_QUALIFICATIONS, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "desc",
    }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">My Educator Profile &amp; Verification</h1>
        <p className="text-sm text-slate-500">Update your bio, hourly rate, and submit credentials for admin verification.</p>
      </div>
      <TeacherProfileClient
        profile={profile}
        teacherProfile={tpData}
        initialQualifications={quals}
      />
    </div>
  );
}
