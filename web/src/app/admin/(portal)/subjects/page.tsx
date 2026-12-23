import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listCollection } from "@/lib/firebase/serverStore";
import { AdminSubjectsClient } from "./AdminSubjectsClient";
import type { Subject } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminSubjectsPage() {
  await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const subjects = await listCollection<Subject>(db, COLLECTIONS.SUBJECTS, {
    sortField: "display_order",
    sortDir: "asc",
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Subjects &amp; Categories</h1>
        <p className="text-sm text-slate-500">Manage academic subjects available across the MENTORA marketplace.</p>
      </div>
      <AdminSubjectsClient initialSubjects={subjects} />
    </div>
  );
}
