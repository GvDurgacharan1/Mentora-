import React from "react";
import Link from "next/link";
import { FileText, Scale } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export const metadata = {
  title: "Terms & Conditions — MENTORA",
};

const CLAUSES = [
  {
    title: "1. Accounts & Role Eligibility",
    body: "Students and teachers maintain separate accounts on MENTORA. Students must provide accurate educational details; teachers must submit genuine qualifications and undergo administrator verification before appearing in public teacher discovery or accepting paid bookings. Administrator accounts are strictly provisioned and cannot be self-registered.",
  },
  {
    title: "2. Booking & Conflict Prevention",
    body: "Confirmed bookings reserve exclusive teacher availability windows stored in UTC and displayed in your local timezone. Simultaneous booking attempts are serialized atomically on the server to prevent double booking.",
  },
  {
    title: "3. Payments, Commissions & Payouts",
    body: "Session fees, platform commissions, refunds, and educator payouts follow transparent platform billing rates. Refunds upon cancellation are calculated in accordance with MENTORA's published Cancellation Policy.",
  },
  {
    title: "4. Academic Conduct & Acceptable Use",
    body: "Harassment, falsified credentials, circumventing platform booking rules, unauthorized sharing of private materials, or automated scraping are strictly prohibited and may result in immediate account suspension.",
  },
  {
    title: "5. Optional AI Guidance Disclaimer",
    body: "MENTORA AI provides supplementary explanations, study plans, and revision questions. AI outputs do not replace certified instruction, official grading, or verified teacher guidance.",
  },
];

export default function TermsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#070B14] dark:text-white">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-blue-100 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300">
              <FileText className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold">Terms &amp; Conditions</h1>
              <p className="text-xs text-slate-500">Platform Rules &amp; User Agreement • Effective December 2026</p>
            </div>
          </div>

          <div className="space-y-6">
            {CLAUSES.map((c) => (
              <section key={c.title} className="space-y-2 border-b border-slate-100 pb-5 last:border-0 dark:border-slate-800">
                <h2 className="text-base font-bold">{c.title}</h2>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{c.body}</p>
              </section>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4 text-xs dark:bg-slate-950">
            <span className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
              <Scale className="h-4 w-4 text-blue-600" /> Fair academic marketplace standards
            </span>
            <div className="flex gap-4 font-bold text-blue-700 dark:text-cyan-400">
              <Link href="/privacy-policy" className="hover:underline">Privacy Policy</Link>
              <Link href="/cancellation-policy" className="hover:underline">Cancellation Policy</Link>
              <Link href="/help-centre" className="hover:underline">Help Centre</Link>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
