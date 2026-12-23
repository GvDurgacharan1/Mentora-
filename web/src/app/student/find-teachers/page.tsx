import React from "react";
import { TeacherExploreClient } from "@/components/TeacherExploreClient";
import { getSessionProfile } from "@/lib/auth/guards";
import { fetchDiscoveryCatalog } from "@/lib/booking/catalogServer";
import { getAdminDb } from "@/lib/firebase/admin";

export const dynamic = "force-dynamic";

export default async function StudentFindTeachersPage() {
  const { userId, profile } = await getSessionProfile();
  const db = getAdminDb();

  const catalog = db
    ? await fetchDiscoveryCatalog(db, userId)
    : { teachers: [], subjects: [], busySlotsByTeacher: {}, favoriteIds: [] };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Find Verified Teachers</h1>
        <p className="text-sm text-slate-500">
          Filter by name, subject, qualification, experience, price range, mode, rating, language, and open dates.
        </p>
      </div>
      <TeacherExploreClient
        teachers={catalog.teachers}
        subjects={catalog.subjects}
        busySlotsByTeacher={catalog.busySlotsByTeacher}
        initialFavoriteIds={catalog.favoriteIds}
        viewerId={userId}
        viewerRole={profile?.role ?? null}
        basePath="/teachers"
      />
    </div>
  );
}
