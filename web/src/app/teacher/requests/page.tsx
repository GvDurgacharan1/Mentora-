import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateBookings, listCollection } from "@/lib/firebase/serverStore";
import { TeacherRequestsClient } from "./TeacherRequestsClient";
import type { AvailabilitySlot, Booking } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherRequestsPage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawBookings, availData] = await Promise.all([
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<AvailabilitySlot>(db, COLLECTIONS.AVAILABILITY, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
    }),
  ]);

  const bookings = await hydrateBookings(db, rawBookings);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Booking Requests &amp; Management</h1>
        <p className="text-sm text-slate-500">
          Review booking references, accept/decline pending or reschedule requests, mark no-shows, and inspect session history.
        </p>
      </div>
      <TeacherRequestsClient
        teacherId={profile.id}
        viewerTimezone={profile.timezone}
        teacherAvailability={availData}
        initialBookings={bookings}
      />
    </div>
  );
}
