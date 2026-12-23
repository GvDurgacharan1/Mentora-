import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateComplaints, listCollection } from "@/lib/firebase/serverStore";
import { AdminUsersClient } from "./AdminUsersClient";
import type { Complaint, Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const adminProfile = await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [usersData, rawComplaints] = await Promise.all([
    listCollection<Profile>(db, COLLECTIONS.PROFILES, {
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<Complaint>(db, COLLECTIONS.COMPLAINTS, {
      sortField: "created_at",
      sortDir: "desc",
      limit: 40,
    }),
  ]);

  const reportsData = await hydrateComplaints(db, rawComplaints);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">User &amp; Account Governance</h1>
        <p className="text-sm text-slate-500">
          Search accounts, inspect verified profiles, activate or suspend users, and review conduct reports.
        </p>
      </div>
      <AdminUsersClient
        currentAdminId={adminProfile.id}
        initialUsers={usersData}
        initialReports={reportsData}
      />
    </div>
  );
}
