import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  getActiveSubscriptionForUser,
  hydratePayments,
  listCollection,
} from "@/lib/firebase/serverStore";
import { StudentPaymentsClient } from "./StudentPaymentsClient";
import { SubscriptionPlansClient } from "@/components/workspace/SubscriptionPlansClient";
import type { Payment, SubscriptionPlan } from "@/types/database";

export const dynamic = "force-dynamic";

interface RefundDoc {
  id: string;
  booking_id: string;
  requested_by: string;
  amount: number;
  reason: string;
  status: string;
  provider_refund_id: string | null;
  created_at: string;
}

export default async function StudentPaymentsPage() {
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawPays, refunds, plans, activeSub] = await Promise.all([
    listCollection<Payment>(db, COLLECTIONS.PAYMENTS, {
      filters: [{ field: "student_id", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<RefundDoc>(db, COLLECTIONS.REFUNDS, {
      filters: [{ field: "requested_by", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<SubscriptionPlan>(db, COLLECTIONS.SUBSCRIPTION_PLANS, {
      filters: [{ field: "is_active", op: "==", value: true }],
      sortField: "monthly_price_usd",
      sortDir: "asc",
    }),
    getActiveSubscriptionForUser(db, profile.id),
  ]);

  const payments = await hydratePayments(db, rawPays);
  const totalPaid = payments
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + Number(p.amount), 0);
  const totalRefunded = payments
    .filter((p) => p.status === "refunded" || p.status === "partially_refunded")
    .reduce((sum, p) => sum + Number(p.amount), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Payments, Receipts &amp; Plans</h1>
          <p className="text-sm text-slate-500">
            Razorpay (INR/UPI) &amp; Stripe checkouts, downloadable official receipts, refund status, and membership perks.
          </p>
        </div>
        <div className="flex gap-3">
          <div className="rounded-2xl border border-blue-100 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs text-slate-500">Total Paid</div>
            <div className="text-xl font-extrabold text-blue-700 dark:text-cyan-400">₹{totalPaid.toFixed(2)}</div>
          </div>
          <div className="rounded-2xl border border-blue-100 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-xs text-slate-500">Refunded</div>
            <div className="text-xl font-extrabold text-emerald-600">₹{totalRefunded.toFixed(2)}</div>
          </div>
        </div>
      </div>

      <StudentPaymentsClient payments={payments} refunds={refunds} />

      <SubscriptionPlansClient plans={plans} initialActiveSubscription={activeSub} />
    </div>
  );
}
