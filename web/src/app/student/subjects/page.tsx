import React from "react";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listCollection } from "@/lib/firebase/serverStore";
import { EmptyState } from "@/components/EmptyState";
import type { Subject } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentSubjectsPage() {
  const db = getAdminDb();
  const subjects: Subject[] = db
    ? await listCollection<Subject>(db, COLLECTIONS.SUBJECTS, {
        filters: [{ field: "is_active", op: "==", value: true }],
        sortField: "display_order",
        sortDir: "asc",
      })
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Academic Subjects</h1>
        <p className="text-sm text-slate-500">Choose a subject to view available verified educators.</p>
      </div>
      {subjects.length === 0 ? (
        <EmptyState icon={BookOpen} title="No subjects available" description="Subjects added by administrators appear here." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((s) => (
            <Link
              key={s.id}
              href={`/teachers?subject=${s.slug}`}
              className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm transition hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900"
            >
              <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-950 dark:text-cyan-300">
                {s.category}
              </span>
              <h2 className="mt-3 text-base font-bold">{s.name}</h2>
              <p className="mt-1 text-xs text-slate-500">{s.description}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
