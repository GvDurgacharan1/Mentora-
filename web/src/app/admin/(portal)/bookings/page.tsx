import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateBookings, hydrateComplaints, listCollection } from "@/lib/firebase/serverStore";
import { AdminBookingsClient } from "./AdminBookingsClient";
import type { Booking, Complaint, Payment, Profile } from "@/types/database";

export const dynamic = "force-dynamic";

interface RefundDoc {
  id: string;
  booking_id: string;
  payment_id: string;
  amount: number;
  reason: string;
  status: string;
  created_at: string;
}

export default async function AdminBookingsPage() {
  await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawBookings, rawTeachers, paymentsData, refundsData, rawComplaints] = await Promise.all([
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<Profile>(db, COLLECTIONS.PROFILES, {
      filters: [{ field: "role", op: "==", value: "teacher" }],
      sortField: "full_name",
      sortDir: "asc",
    }),
    listCollection<Payment>(db, COLLECTIONS.PAYMENTS),
    listCollection<RefundDoc>(db, COLLECTIONS.REFUNDS),
    listCollection<Complaint>(db, COLLECTIONS.COMPLAINTS, {
      sortField: "created_at",
      sortDir: "desc",
    }),
  ]);

  const [bookingsData, complaintsData] = await Promise.all([
    hydrateBookings(db, rawBookings),
    hydrateComplaints(db, rawComplaints),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Booking Management &amp; Dispute Resolution</h1>
        <p className="text-sm text-slate-500">
          Filter reservations by date, status, or teacher; review booking timelines; investigate complaints; and process cancellations or refunds.
        </p>
      </div>
      <AdminBookingsClient
        initialBookings={bookingsData}
        teachers={rawTeachers.map((t) => ({ id: t.id, full_name: t.full_name, email: t.email }))}
        initialPayments={paymentsData}
        initialRefunds={refundsData}
        initialComplaints={complaintsData}
      />
    </div>
  );
}
