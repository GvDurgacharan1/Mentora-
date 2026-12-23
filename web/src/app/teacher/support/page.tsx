import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listCollection } from "@/lib/firebase/serverStore";
import { SupportClient } from "@/components/workspace/SupportClient";
import type { Complaint } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherSupportPage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const tickets = await listCollection<Complaint>(db, COLLECTIONS.COMPLAINTS, {
    filters: [{ field: "reporter_id", op: "==", value: profile.id }],
    sortField: "created_at",
    sortDir: "desc",
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Educator Support</h1>
        <p className="text-sm text-slate-500">Contact MENTORA administration regarding verification, payouts, or student conduct.</p>
      </div>
      <SupportClient userId={profile.id} initialTickets={tickets} />
    </div>
  );
}
