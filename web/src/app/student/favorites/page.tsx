import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocsMapByIds, listCollection } from "@/lib/firebase/serverStore";
import { FavoritesClient, type FavoriteTeacherItem } from "./FavoritesClient";
import type { Profile, TeacherProfile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentFavoritesPage() {
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const favDocs = await listCollection<{ id: string; student_id: string; teacher_id: string }>(
    db,
    COLLECTIONS.FAVORITES,
    { filters: [{ field: "student_id", op: "==", value: profile.id }] }
  );

  const teacherIds = favDocs.map((f) => f.teacher_id);
  const [profileMap, tpMap] = await Promise.all([
    getDocsMapByIds<Profile>(db, COLLECTIONS.PROFILES, teacherIds),
    getDocsMapByIds<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, teacherIds),
  ]);

  const items: FavoriteTeacherItem[] = favDocs.map((f) => ({
    id: f.id,
    teacher_id: f.teacher_id,
    teacher: profileMap[f.teacher_id]
      ? {
          id: profileMap[f.teacher_id].id,
          full_name: profileMap[f.teacher_id].full_name,
          email: profileMap[f.teacher_id].email,
        }
      : undefined,
    teacher_profile: tpMap[f.teacher_id]
      ? {
          headline: tpMap[f.teacher_id].headline,
          hourly_rate: tpMap[f.teacher_id].hourly_rate,
          rating_avg: tpMap[f.teacher_id].rating_avg,
        }
      : undefined,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Favorite Teachers</h1>
        <p className="text-sm text-slate-500">Quick access to your preferred educators.</p>
      </div>
      <FavoritesClient initialItems={items} />
    </div>
  );
}
