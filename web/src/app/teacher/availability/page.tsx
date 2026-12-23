import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listCollection } from "@/lib/firebase/serverStore";
import { TeacherAvailabilityClient } from "./TeacherAvailabilityClient";
import type { AvailabilitySlot } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherAvailabilityPage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const slots = await listCollection<AvailabilitySlot>(db, COLLECTIONS.AVAILABILITY, {
    filters: [{ field: "teacher_id", op: "==", value: profile.id }],
    sortField: "start_time",
    sortDir: "asc",
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Availability Calendar</h1>
        <p className="text-sm text-slate-500">Define weekly recurring office hours or specific bookable dates.</p>
      </div>
      <TeacherAvailabilityClient teacherId={profile.id} initialSlots={slots} />
    </div>
  );
}
