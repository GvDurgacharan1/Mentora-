import React from "react";
import { Award, Globe, Lock, Users } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { getSessionProfile } from "@/lib/auth/guards";

export default async function AboutPage() {
  const { profile } = await getSessionProfile();

  return (
    <div className="min-h-screen bg-[#F0F7FF] dark:bg-[#070B14]">
      <Navbar userRole={profile?.role} userName={profile?.full_name} />
      <main className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-blue-100 bg-white p-8 shadow-sm sm:p-12 dark:border-slate-800 dark:bg-slate-900">
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-950 dark:text-cyan-300">
            About MENTORA
          </span>
          <h1 className="mt-4 text-3xl font-extrabold text-slate-900 sm:text-4xl dark:text-white">
            Learn Better. Connect Smarter. Grow Together.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300">
            MENTORA connects ambitious learners with verified educators through transparent scheduling,
            atomic booking integrity, live interactive classrooms, structured assignments, and real-time
            messaging across Web and Mobile.
          </p>

          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            {[
              { icon: Award, title: "Academic Rigor", desc: "Every teacher profile undergoes document verification before accepting students." },
              { icon: Lock, title: "Server-Verified Security", desc: "Role permissions, commissions, and row-level data isolation are enforced in PostgreSQL." },
              { icon: Globe, title: "Cross-Platform Continuity", desc: "Changes made in Next.js web reflect instantaneously in Expo Go and Kotlin Android." },
              { icon: Users, title: "Transparent Marketplace", desc: "Clear hourly pricing, verified student reviews, and structured dispute resolution." },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="rounded-2xl bg-[#F0F7FF] p-5 dark:bg-slate-950">
                  <Icon className="mb-2 h-6 w-6 text-blue-700 dark:text-cyan-400" />
                  <h2 className="text-base font-bold">{item.title}</h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
