import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateBookings, listCollection } from "@/lib/firebase/serverStore";
import { AcademicCalendarClient } from "@/components/workspace/AcademicCalendarClient";
import type { Booking, OnlineClass } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentCalendarPage() {
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawBookings, classRows] = await Promise.all([
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [{ field: "student_id", op: "==", value: profile.id }],
      sortField: "start_at",
      sortDir: "asc",
    }),
    listCollection<OnlineClass>(db, COLLECTIONS.CLASSES, {
      filters: [{ field: "student_id", op: "==", value: profile.id }],
    }),
  ]);

  const bookings = await hydrateBookings(db, rawBookings, { includeEvents: false });
  const classMap: Record<string, string> = {};
  classRows.forEach((c) => {
    classMap[c.booking_id] = c.id;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Academic Calendar</h1>
        <p className="text-sm text-slate-500">
          Interactive monthly and agenda calendar synchronized with your timezone and live bookings.
        </p>
      </div>
      <AcademicCalendarClient
        role="student"
        bookings={bookings}
        classByBookingId={classMap}
        defaultTimezone={profile.timezone}
      />
    </div>
  );
}
