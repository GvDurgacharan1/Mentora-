import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydratePayments, hydrateTeachers, listCollection } from "@/lib/firebase/serverStore";
import { AdminPaymentsClient } from "./AdminPaymentsClient";
import type { Booking, Payment, PayoutRecord, TeacherProfile, TransactionLog } from "@/types/database";

export const dynamic = "force-dynamic";

interface RefundDoc {
  id: string;
  payment_id: string;
  booking_id: string;
  amount: number;
  reason: string;
  status: string;
  provider_refund_id: string | null;
  created_at: string;
}

export default async function AdminPaymentsPage() {
  await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawPays, refs, payouts, rawTeachers, completedBookings, txLogs] = await Promise.all([
    listCollection<Payment>(db, COLLECTIONS.PAYMENTS, {
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<RefundDoc>(db, COLLECTIONS.REFUNDS, {
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<PayoutRecord>(db, COLLECTIONS.PAYOUTS, {
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, {
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [{ field: "status", op: "==", value: "completed" }],
    }),
    listCollection<TransactionLog>(db, COLLECTIONS.TRANSACTION_LOGS, {
      sortField: "created_at",
      sortDir: "desc",
      limit: 80,
    }),
  ]);

  const [pays, teachers] = await Promise.all([
    hydratePayments(db, rawPays),
    hydrateTeachers(db, rawTeachers),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Payments, Refunds &amp; Teacher Payouts</h1>
        <p className="text-sm text-slate-500">
          Monitor captured and failed transactions, process refund requests, disburse teacher payouts, and inspect the immutable transaction ledger.
        </p>
      </div>
      <AdminPaymentsClient
        initialPayments={pays}
        initialRefunds={refs}
        initialPayouts={payouts}
        teachers={teachers}
        completedBookingIds={completedBookings.map((b) => b.id)}
        transactionLogs={txLogs}
      />
    </div>
  );
}
