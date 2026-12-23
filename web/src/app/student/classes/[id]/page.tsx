import React from "react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocById, hydrateClasses, listCollection } from "@/lib/firebase/serverStore";
import { LiveClassroomClient } from "@/components/workspace/LiveClassroomClient";
import type { AttendanceRecord, LearningMaterial, OnlineClass } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentClassroomDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) notFound();

  const rawCls = await getDocById<OnlineClass>(db, COLLECTIONS.CLASSES, id);
  if (!rawCls) notFound();
  if (profile.role !== "admin" && rawCls.student_id !== profile.id) notFound();

  const [cls] = await hydrateClasses(db, [rawCls]);
  const [mats, att] = await Promise.all([
    listCollection<LearningMaterial>(db, COLLECTIONS.LEARNING_MATERIALS, {
      filters: [{ field: "teacher_id", op: "==", value: cls.teacher_id }],
      sortField: "created_at",
      sortDir: "desc",
      limit: 15,
    }),
    getDocById<AttendanceRecord>(db, COLLECTIONS.ATTENDANCE, `att_${id}_${cls.student_id}`),
  ]);

  return (
    <LiveClassroomClient
      cls={cls}
      role={profile.role}
      userId={profile.id}
      userName={profile.full_name || profile.email}
      initialMaterials={mats}
      initialAttendance={att}
    />
  );
}
