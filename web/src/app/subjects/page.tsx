import React from "react";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { EmptyState } from "@/components/EmptyState";
import { getSessionProfile } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listCollection } from "@/lib/firebase/serverStore";
import type { Subject } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function SubjectsPage() {
  const { profile } = await getSessionProfile();
  const db = getAdminDb();
  const subjects: Subject[] = db
    ? await listCollection<Subject>(db, COLLECTIONS.SUBJECTS, {
        filters: [{ field: "is_active", op: "==", value: true }],
        sortField: "display_order",
        sortDir: "asc",
      })
    : [];

  return (
    <div className="min-h-screen bg-[#F0F7FF] dark:bg-[#070B14]">
      <Navbar userRole={profile?.role} userName={profile?.full_name} />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">Academic Subjects</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Select a subject to discover verified teachers and open booking slots.
          </p>
        </div>

        {subjects.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No active subjects found"
            description="Run npm run seed:firebase or add subjects from the Admin Portal."
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {subjects.map((subject) => (
              <Link
                key={subject.id}
                href={`/teachers?subject=${subject.slug}`}
                className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <span className="inline-block rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-950 dark:text-cyan-300">
                  {subject.category}
                </span>
                <h2 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">{subject.name}</h2>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{subject.description}</p>
              </Link>
            ))}
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
