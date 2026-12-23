import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydratePayments, listCollection } from "@/lib/firebase/serverStore";
import { TeacherEarningsClient } from "./TeacherEarningsClient";
import type { Booking, Payment, PayoutRecord } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherEarningsPage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawPays, completedBookings, payouts, allTeacherRefunds] = await Promise.all([
    listCollection<Payment>(db, COLLECTIONS.PAYMENTS, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [
        { field: "teacher_id", op: "==", value: profile.id },
        { field: "status", op: "==", value: "completed" },
      ],
    }),
    listCollection<PayoutRecord>(db, COLLECTIONS.PAYOUTS, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<{
      id: string;
      payment_id: string;
      booking_id: string;
      teacher_id?: string;
      amount: number;
      reason: string;
      status: string;
      created_at: string;
    }>(db, COLLECTIONS.REFUNDS, {
      filters: [{ field: "teacher_id", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "desc",
    }),
  ]);

  const payments = await hydratePayments(db, rawPays);
  const completedBookingIds = completedBookings.map((b) => b.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Earnings &amp; Payouts</h1>
        <p className="text-sm text-slate-500">
          Available balance, pending sessions, commission deductions, refund adjustments, and payouts.
        </p>
      </div>

      <TeacherEarningsClient
        payments={payments}
        completedBookingIds={completedBookingIds}
        refunds={allTeacherRefunds}
        payouts={payouts}
      />
    </div>
  );
}
