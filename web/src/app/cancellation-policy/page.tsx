import React from "react";
import Link from "next/link";
import { CalendarX2, CheckCircle2, Clock, RefreshCw } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export const metadata = {
  title: "Cancellation Policy — MENTORA",
};

const TIERS = [
  {
    window: "24+ hours before session start",
    refund: "100% Refund",
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300",
    detail: "Students who cancel at least 24 hours before the scheduled UTC start time receive a full refund request automatically queued in the billing ledger.",
  },
  {
    window: "2 to 24 hours before session start",
    refund: "50% Refund",
    badge: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300",
    detail: "Late cancellations compensate the educator for reserved calendar capacity while returning 50% of the session fee to the student.",
  },
  {
    window: "Under 2 hours before session start",
    refund: "0% Refund",
    badge: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300",
    detail: "Last-minute cancellations within 2 hours of class start are non-refundable unless cancelled by the teacher or administrator.",
  },
  {
    window: "Teacher or Admin Cancellation",
    refund: "100% Refund",
    badge: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-cyan-300",
    detail: "If an educator declines or cancels a paid booking at any time, a 100% refund is issued regardless of notice window.",
  },
];

export default function CancellationPolicyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#070B14] dark:text-white">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-blue-100 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-300">
              <CalendarX2 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold">Booking &amp; Cancellation Policy</h1>
              <p className="text-xs text-slate-500">Transparent rules protecting both learners and educators</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {TIERS.map((tier) => (
              <div key={tier.window} className="rounded-2xl border border-slate-200 p-5 dark:border-slate-800">
                <span className={`inline-block rounded-full border px-3 py-1 text-xs font-extrabold ${tier.badge}`}>
                  {tier.refund}
                </span>
                <h2 className="mt-3 flex items-center gap-2 text-sm font-bold">
                  <Clock className="h-4 w-4 text-blue-600" /> {tier.window}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{tier.detail}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 space-y-3 rounded-2xl bg-blue-50/70 p-5 text-xs text-slate-700 dark:bg-blue-950/30 dark:text-slate-300">
            <div className="flex items-center gap-2 font-bold text-blue-900 dark:text-cyan-200">
              <RefreshCw className="h-4 w-4" /> Rescheduling &amp; Slot Locks
            </div>
            <p>
              Rescheduling moves your reservation atomically to another conflict-free teacher slot and notifies your educator immediately. Cancelled booking slots are released instantly for other students.
            </p>
            <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" /> Automatic policy summaries appear on every booking receipt and cancellation modal.
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/teachers" className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-800">
              Explore Teachers
            </Link>
            <Link href="/help-centre" className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold hover:bg-slate-50 dark:border-slate-700">
              Visit Help Centre
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
