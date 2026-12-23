import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateClasses, listCollection } from "@/lib/firebase/serverStore";
import { StatusBadge } from "@/components/StatusBadge";
import type { OnlineClass } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminClassesPage() {
  await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const rawClasses = await listCollection<OnlineClass>(db, COLLECTIONS.CLASSES, {
    sortField: "scheduled_start",
    sortDir: "desc",
  });
  const classes = await hydrateClasses(db, rawClasses);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Online Classes Monitor</h1>
        <p className="text-sm text-slate-500">Live and completed video classroom rooms across the platform.</p>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-blue-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase text-slate-500 dark:border-slate-800">
            <tr>
              <th className="px-5 py-3.5">Class</th>
              <th className="px-5 py-3.5">Room Code</th>
              <th className="px-5 py-3.5">Teacher</th>
              <th className="px-5 py-3.5">Student</th>
              <th className="px-5 py-3.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {classes.map((c) => (
              <tr key={c.id}>
                <td className="px-5 py-3.5 font-semibold">{c.title}</td>
                <td className="px-5 py-3.5 font-mono text-xs">{c.room_code}</td>
                <td className="px-5 py-3.5 text-xs">{c.teacher?.full_name}</td>
                <td className="px-5 py-3.5 text-xs">{c.student?.full_name}</td>
                <td className="px-5 py-3.5"><StatusBadge status={c.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
