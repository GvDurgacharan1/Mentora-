import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocsMapByIds, listByFieldValues, listCollection } from "@/lib/firebase/serverStore";
import type { Assignment, Booking, LearningMaterial, OnlineClass, Profile, Subject } from "@/types/database";

export async function GET(request: Request) {
  const session = await getVerifiedServerSession(request);
  if (
    !session.uid || !session.profile || session.profile.id !== session.uid ||
    session.profile.status !== "active" || session.profile.role !== "student"
  ) {
    return NextResponse.json({ error: "Active student sign-in is required" }, { status: 401 });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Student schedule is unavailable" }, { status: 503 });

  try {
    const [bookings, classes, ownAssignments, sharedAssignments] = await Promise.all([
      listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
        filters: [{ field: "student_id", op: "==", value: session.uid }],
        limit: 500,
      }),
      listCollection<OnlineClass>(db, COLLECTIONS.CLASSES, {
        filters: [{ field: "student_id", op: "==", value: session.uid }],
        limit: 500,
      }),
      listCollection<Assignment>(db, COLLECTIONS.ASSIGNMENTS, {
        filters: [{ field: "student_id", op: "==", value: session.uid }],
        limit: 200,
      }),
      listCollection<Assignment>(db, COLLECTIONS.ASSIGNMENTS, {
        filters: [{ field: "student_id", op: "==", value: null }],
        limit: 200,
      }),
    ]);

    const enrolledTeacherIds = Array.from(new Set(
      bookings
        .filter((booking) => ["confirmed", "completed"].includes(booking.status))
        .map((booking) => booking.teacher_id)
    ));
    const [materials, subjects, teacherProfiles] = await Promise.all([
      listByFieldValues<LearningMaterial>(db, COLLECTIONS.LEARNING_MATERIALS, "teacher_id", enrolledTeacherIds),
      getDocsMapByIds<Subject>(db, COLLECTIONS.SUBJECTS, bookings.map((booking) => booking.subject_id)),
      getDocsMapByIds<Profile>(db, COLLECTIONS.PROFILES, bookings.map((booking) => booking.teacher_id)),
    ]);

    const visibleMaterials = materials
      .filter((material) => material.visibility === "public" || material.visibility === "enrolled_students")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 100);
    const visibleAssignments = [...ownAssignments, ...sharedAssignments]
      .filter((assignment) => assignment.status === "published")
      .sort((a, b) => a.due_at.localeCompare(b.due_at))
      .slice(0, 100);

    return NextResponse.json({
      bookings: bookings
        .map((booking) => ({
          ...booking,
          subjects: subjects[booking.subject_id] ?? null,
          teacher: teacherProfiles[booking.teacher_id] ?? null,
        }))
        .sort((a, b) => a.start_at.localeCompare(b.start_at)),
      classes: classes.sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start)),
      materials: visibleMaterials,
      assignments: visibleAssignments,
    }, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    console.error("[student/schedule] load failed:", error);
    return NextResponse.json({ error: "Could not load your schedule" }, { status: 500 });
  }
}
