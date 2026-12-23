import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateComplaints, listCollection } from "@/lib/firebase/serverStore";
import { AdminComplaintsClient } from "./AdminComplaintsClient";
import type { Complaint } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminComplaintsPage() {
  const profile = await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const rawComplaints = await listCollection<Complaint>(db, COLLECTIONS.COMPLAINTS, {
    sortField: "created_at",
    sortDir: "desc",
  });
  const complaints = await hydrateComplaints(db, rawComplaints);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Complaints &amp; Support Disputes</h1>
        <p className="text-sm text-slate-500">Investigate user reports and issue formal resolutions.</p>
      </div>
      <AdminComplaintsClient adminId={profile.id} initialComplaints={complaints} />
    </div>
  );
}
