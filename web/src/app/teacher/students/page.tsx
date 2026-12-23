import React from "react";
import Link from "next/link";
import { MessageSquare, Users } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateBookings, listCollection } from "@/lib/firebase/serverStore";
import { EmptyState } from "@/components/EmptyState";
import type { Booking } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherStudentsPage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const rawBookings = await listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
    filters: [{ field: "teacher_id", op: "==", value: profile.id }],
  });
  const bookings = await hydrateBookings(db, rawBookings);

  const studentMap = new Map<string, { name: string; email: string; sessions: number }>();
  bookings.forEach((b) => {
    const existing = studentMap.get(b.student_id) ?? {
      name: b.student?.full_name || "Student",
      email: b.student?.email || "",
      sessions: 0,
    };
    existing.sessions += 1;
    studentMap.set(b.student_id, existing);
  });

  const students = Array.from(studentMap.entries());

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">My Students</h1>
        <p className="text-sm text-slate-500">Learners enrolled in your sessions.</p>
      </div>
      {students.length === 0 ? (
        <EmptyState icon={Users} title="No students yet" description="Students who book sessions with you appear in this roster." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {students.map(([id, info]) => (
            <div key={id} className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="text-base font-bold">{info.name}</div>
              <div className="text-xs text-slate-500">{info.email}</div>
              <div className="mt-4 flex items-center justify-between text-xs">
                <span className="font-semibold text-blue-700 dark:text-cyan-400">{info.sessions} booking(s)</span>
                <Link href="/teacher/messages" className="inline-flex items-center gap-1 font-bold hover:underline">
                  <MessageSquare className="h-3.5 w-3.5" /> Message
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
