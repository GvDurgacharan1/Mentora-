import React from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocsMapByIds, listCollection } from "@/lib/firebase/serverStore";
import { StatusBadge } from "@/components/StatusBadge";
import type { Profile, StudentProfile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminStudentsPage() {
  await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const rawStudents = await listCollection<StudentProfile>(db, COLLECTIONS.STUDENT_PROFILES, {
    sortField: "created_at",
    sortDir: "desc",
  });
  const profileMap = await getDocsMapByIds<Profile>(
    db,
    COLLECTIONS.PROFILES,
    rawStudents.map((s) => s.id)
  );
  const data = rawStudents.map((s) => ({
    ...s,
    profiles: profileMap[s.id] ?? null,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Student Management</h1>
          <p className="text-sm text-slate-500">
            Monitor learner accounts, academic focus, completed hours, and account statuses.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/admin/users"
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
          >
            User Governance
          </Link>
          <a
            href="/api/admin/reports/export?type=students&format=pdf"
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
          >
            <Download className="h-3.5 w-3.5" /> Export PDF
          </a>
          <a
            href="/api/admin/reports/export?type=students&format=xlsx"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800"
          >
            <Download className="h-3.5 w-3.5" /> Export Excel
          </a>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-blue-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase text-slate-500 dark:border-slate-800">
            <tr>
              <th className="px-5 py-3.5">Student</th>
              <th className="px-5 py-3.5">Level &amp; Course</th>
              <th className="px-5 py-3.5">Sessions</th>
              <th className="px-5 py-3.5">Minutes / Streak</th>
              <th className="px-5 py-3.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data ?? []).map((s) => (
              <tr key={s.id}>
                <td className="px-5 py-3.5">
                  <div className="font-bold">{s.profiles?.full_name || "Learner"}</div>
                  <div className="text-xs text-slate-500">{s.profiles?.email}</div>
                </td>
                <td className="px-5 py-3.5 text-xs">
                  <div>{s.grade_level}</div>
                  <div className="text-slate-500">{s.course || s.school_or_institution || "—"}</div>
                </td>
                <td className="px-5 py-3.5 font-semibold">{s.total_sessions_completed}</td>
                <td className="px-5 py-3.5 text-xs">
                  {s.total_learning_minutes} min • {s.streak_days}d streak
                </td>
                <td className="px-5 py-3.5">
                  <StatusBadge status={s.profiles?.status || "active"} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
