import React from "react";
import Link from "next/link";
import { CalendarCheck, CheckCircle2, CreditCard, ShieldCheck, UserPlus, Video } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { getSessionProfile } from "@/lib/auth/guards";

export default async function HowItWorksPage() {
  const { profile } = await getSessionProfile();
  const steps = [
    { icon: UserPlus, title: "1. Dedicated Role Onboarding", desc: "Students and educators register separately. Teachers submit diplomas and credentials for admin verification." },
    { icon: ShieldCheck, title: "2. Admin Credential Verification", desc: "Only verified educators appear in public search and accept student bookings." },
    { icon: CalendarCheck, title: "3. Real-Time Slot Selection", desc: "Choose from teacher-defined weekly or custom slots backed by PostgreSQL double-booking prevention." },
    { icon: CreditCard, title: "4. Transparent Checkout", desc: "Pay securely via Stripe or Sandbox checkout with automatic commission breakdown and refund support." },
    { icon: Video, title: "5. Live Video Classroom", desc: "Confirmed sessions create instant video rooms with attendance tracking and downloadable materials." },
    { icon: CheckCircle2, title: "6. Assignments, Progress & Reviews", desc: "Submit assignments, track learning hours, chat in real time, and leave verified reviews." },
  ];

  return (
    <div className="min-h-screen bg-[#F0F7FF] dark:bg-[#070B14]">
      <Navbar userRole={profile?.role} userName={profile?.full_name} />
      <main className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="text-center">
          <h1 className="text-3xl font-extrabold text-slate-900 sm:text-4xl dark:text-white">How MENTORA Works</h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            End-to-end academic coordination built on a single shared backend for Web, Expo Go, and Android.
          </p>
        </div>
        <div className="mt-10 grid gap-6 sm:grid-cols-2">
          {steps.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.title} className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-cyan-400">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="text-base font-bold">{s.title}</h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{s.desc}</p>
              </div>
            );
          })}
        </div>
        <div className="mt-10 text-center">
          <Link href="/register" className="inline-flex rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-800">
            Create Your Account
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
