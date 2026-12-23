import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateBookings, listCollection } from "@/lib/firebase/serverStore";
import { AcademicCalendarClient } from "@/components/workspace/AcademicCalendarClient";
import type { AvailabilitySlot, Booking, OnlineClass } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherSchedulePage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawBookings, availRows, classRows] = await Promise.all([
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
      sortField: "start_at",
      sortDir: "asc",
    }),
    listCollection<AvailabilitySlot>(db, COLLECTIONS.AVAILABILITY, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
      sortField: "start_time",
      sortDir: "asc",
    }),
    listCollection<OnlineClass>(db, COLLECTIONS.CLASSES, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
    }),
  ]);

  const bookings = await hydrateBookings(db, rawBookings);
  const classMap: Record<string, string> = {};
  classRows.forEach((c) => {
    classMap[c.booking_id] = c.id;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Teaching Schedule &amp; Calendar</h1>
        <p className="text-sm text-slate-500">
          Interactive monthly grid showing open availability windows, blocked dates, and scheduled student sessions.
        </p>
      </div>
      <AcademicCalendarClient
        role="teacher"
        bookings={bookings}
        availability={availRows}
        classByBookingId={classMap}
        defaultTimezone={profile.timezone}
      />
    </div>
  );
}
