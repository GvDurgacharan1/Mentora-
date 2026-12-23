import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateBookings, listCollection } from "@/lib/firebase/serverStore";
import { StudentBookingsClient } from "./StudentBookingsClient";
import type { Booking, Payment } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentBookingsPage() {
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawBookings, pData] = await Promise.all([
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [{ field: "student_id", op: "==", value: profile.id }],
      sortField: "start_at",
      sortDir: "desc",
    }),
    listCollection<Payment>(db, COLLECTIONS.PAYMENTS, {
      filters: [{ field: "student_id", op: "==", value: profile.id }],
    }),
  ]);

  const bookings = await hydrateBookings(db, rawBookings, { includeEvents: false });
  const payMap: Record<string, Payment> = {};
  pData.forEach((p) => {
    payMap[p.booking_id] = p;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">My Bookings &amp; History</h1>
        <p className="text-sm text-slate-500">
          Track booking references, reschedule into available teacher slots, view cancellation policies, and review booking history.
        </p>
      </div>
      <StudentBookingsClient
        studentId={profile.id}
        viewerTimezone={profile.timezone}
        initialBookings={bookings}
        paymentsByBooking={payMap}
      />
    </div>
  );
}
