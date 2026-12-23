import React from "react";
import Link from "next/link";
import { Lock, ShieldCheck } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export const metadata = {
  title: "Privacy Policy — MENTORA",
};

const SECTIONS = [
  {
    title: "1. Information We Collect",
    body: "MENTORA collects only the academic and account information necessary to operate tutoring bookings and live sessions: full name, email address, phone number, role (student or teacher), educational background, qualifications, availability schedules, bookings, chat messages, and payment transaction references.",
  },
  {
    title: "2. Credential & Document Privacy",
    body: "Teacher identity and degree verification documents uploaded to Firebase Storage (teacher-documents) are strictly private, encrypted at rest, never publicly indexed, and accessible only to the owning educator and authorized MENTORA administrators via short-lived signed URLs.",
  },
  {
    title: "3. Payment & Financial Security",
    body: "MENTORA never stores raw credit/debit card numbers, CVVs, or UPI PINs. All payments are processed via Razorpay or Stripe using cryptographic HMAC-SHA256 verification and idempotency keys.",
  },
  {
    title: "4. Real-Time Messaging, Classes & AI Assistant",
    body: "Conversations and classroom access tokens are scoped strictly to authorized session participants. When using the optional MENTORA AI assistant, API keys remain exclusively on backend servers and educational prompts are never exposed to other users.",
  },
  {
    title: "5. Your Privacy Rights & Contact",
    body: "You may update your profile details or theme/timezone preferences anytime under Settings. For data deletion, export requests, or privacy questions, contact privacy@mentora.edu or use the Support portal.",
  },
];

export default function PrivacyPolicyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#070B14] dark:text-white">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-blue-100 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-cyan-400">
              <Lock className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold">Privacy Policy</h1>
              <p className="text-xs text-slate-500">Effective Date: December 2026 • MENTORA Platform</p>
            </div>
          </div>

          <div className="space-y-6">
            {SECTIONS.map((s) => (
              <section key={s.title} className="space-y-2 border-b border-slate-100 pb-5 last:border-0 dark:border-slate-800">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{s.title}</h2>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{s.body}</p>
              </section>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-blue-50/60 p-4 text-xs dark:bg-blue-950/30">
            <span className="inline-flex items-center gap-2 font-semibold text-blue-900 dark:text-cyan-200">
              <ShieldCheck className="h-4 w-4 text-emerald-600" /> Protected by Firebase Security Rules &amp; Role Isolation
            </span>
            <div className="flex gap-4 font-bold text-blue-700 dark:text-cyan-400">
              <Link href="/terms" className="hover:underline">Terms &amp; Conditions</Link>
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
