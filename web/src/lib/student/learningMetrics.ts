import type { Firestore } from "firebase-admin/firestore";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listCollection } from "@/lib/firebase/serverStore";
import type { AttendanceRecord } from "@/types/database";

interface CompletedClass {
  id: string;
  actual_start?: string | null;
  actual_end?: string | null;
  scheduled_start?: string;
  scheduled_end?: string;
  status?: string;
}

export async function getStudentLearningMetrics(db: Firestore, studentId: string) {
  const [attendance, completedClasses] = await Promise.all([
    listCollection<AttendanceRecord>(db, COLLECTIONS.ATTENDANCE, {
      filters: [{ field: "student_id", op: "==", value: studentId }],
    }),
    listCollection<CompletedClass>(db, COLLECTIONS.CLASSES, {
      // Query by the owner field only, then filter status locally. This avoids
      // requiring a composite index just to render the student dashboard.
      filters: [{ field: "student_id", op: "==", value: studentId }],
    }),
  ]);

  const attendanceByClass = new Map(attendance.map((record) => [record.class_id, record]));
  let totalLearningMinutes = 0;
  let completedSessions = 0;

  for (const classRow of completedClasses) {
    if (classRow.status !== "ended") continue;
    const record = attendanceByClass.get(classRow.id);
    if (!record || !["present", "late"].includes(record.status)) continue;

    const startMs = Date.parse(classRow.actual_start || "");
    const endMs = Date.parse(classRow.actual_end || "");
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

    const actualMinutes = Math.floor((endMs - startMs) / 60_000);
    const scheduledMinutes = Math.floor(
      (Date.parse(classRow.scheduled_end || "") - Date.parse(classRow.scheduled_start || "")) / 60_000
    );
    const creditedMinutes = Number.isFinite(scheduledMinutes) && scheduledMinutes > 0
      ? Math.min(actualMinutes, scheduledMinutes)
      : actualMinutes;
    if (creditedMinutes <= 0) continue;

    totalLearningMinutes += creditedMinutes;
    completedSessions += 1;
  }

  const attendedRecords = attendance.filter((record) => ["present", "late"].includes(record.status)).length;
  const attendanceRate = attendance.length
    ? Math.round((attendedRecords / attendance.length) * 100)
    : 0;

  return { completedSessions, totalLearningMinutes, attendanceRate };
}
