import React from "react";
import Link from "next/link";
import { ArrowLeft, HelpCircle, Mail, ShieldAlert } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export const metadata = {
  title: "Account Suspended — MENTORA",
};

export default function AccountSuspendedPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#070B14] dark:text-white">
      <Navbar />
      <main className="mx-auto flex w-full max-w-2xl flex-1 items-center px-4 py-16">
        <div className="w-full rounded-3xl border border-red-200 bg-white p-8 shadow-sm dark:border-red-900/50 dark:bg-slate-900">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <span className="inline-block rounded-full bg-red-50 px-3 py-1 text-xs font-bold uppercase tracking-wider text-red-700 dark:bg-red-950/60 dark:text-red-300">
            Account Restricted
          </span>
          <h1 className="mt-3 text-2xl font-extrabold">Your Account Is Currently Suspended</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Access to bookings, live classes, messaging, and payouts is temporarily paused due to an administrative moderation review, policy compliance notice, or billing discrepancy.
          </p>

          <div className="mt-6 space-y-2 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
            <p className="font-bold text-slate-800 dark:text-slate-200">What you can do next:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Check your registered email inbox for any notice from the MENTORA Trust &amp; Safety team.</li>
              <li>Review our platform rules under Terms &amp; Conditions and Cancellation Policy.</li>
              <li>Submit an appeal or verification clarification through MENTORA Support.</li>
            </ul>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/contact"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-800"
            >
              <Mail className="h-4 w-4" /> Contact Support / Appeal
            </Link>
            <Link
              href="/help-centre"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <HelpCircle className="h-4 w-4" /> Help Centre
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Sign In
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
