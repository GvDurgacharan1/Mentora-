import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateTeachers, listCollection } from "@/lib/firebase/serverStore";
import type { Subject, TeacherProfile } from "@/types/database";
import { AdminTeachersClient, type AdminTeacherRow } from "./AdminTeachersClient";

export const dynamic = "force-dynamic";

export default async function AdminTeachersPage() {
  await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawTeachers, rawSubjects] = await Promise.all([
    listCollection<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, {
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<Subject>(db, COLLECTIONS.SUBJECTS, {
      filters: [{ field: "is_active", op: "==", value: true }],
      sortField: "display_order",
      sortDir: "asc",
    }),
  ]);

  const hydratedTeachers = await hydrateTeachers(db, rawTeachers);

  const initialTeachers: AdminTeacherRow[] = hydratedTeachers.map((t) => ({
    id: t.id,
    full_name: t.profiles?.full_name || "Educator",
    username: t.profiles?.username ?? null,
    email: t.profiles?.email || "",
    status: t.profiles?.status || "active",
    verification_status: t.verification_status || "pending",
    hourly_rate: Number(t.hourly_rate ?? 0),
    primary_qualification: t.primary_qualification || t.headline || "",
    headline: t.headline || "",
    teaching_mode: t.teaching_mode || "online",
    languages: Array.isArray(t.languages) ? t.languages : ["English"],
    rating_avg: Number(t.rating_avg ?? 0),
    total_reviews: Number(t.review_count ?? 0),
    subject_names: Array.isArray(t.teacher_subjects)
      ? t.teacher_subjects
          .map((ts) => ts.subjects?.name)
          .filter((name): name is string => Boolean(name))
      : [],
    created_at: t.created_at || "",
  }));

  const availableSubjects = rawSubjects.map((s) => ({ id: s.id, name: s.name }));

  return (
    <AdminTeachersClient
      initialTeachers={initialTeachers}
      availableSubjects={availableSubjects}
    />
  );
}
