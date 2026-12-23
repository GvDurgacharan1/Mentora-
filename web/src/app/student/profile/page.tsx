import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocById } from "@/lib/firebase/serverStore";
import { ProfileSettingsClient } from "@/components/workspace/ProfileSettingsClient";
import type { StudentProfile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentProfilePage() {
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const sp = await getDocById<StudentProfile>(db, COLLECTIONS.STUDENT_PROFILES, profile.id);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Student Profile</h1>
        <p className="text-sm text-slate-500">Keep your personal details and academic goals updated.</p>
      </div>
      <ProfileSettingsClient profile={profile} studentProfile={sp} />
    </div>
  );
}
