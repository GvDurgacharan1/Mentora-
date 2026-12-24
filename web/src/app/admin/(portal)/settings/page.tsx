import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listCollection } from "@/lib/firebase/serverStore";
import { AdminSettingsClient } from "./AdminSettingsClient";

export const dynamic = "force-dynamic";

interface SettingDoc {
  id: string;
  key: string;
  value: unknown;
  description?: string;
}

export default async function AdminSettingsPage() {
  const profile = await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const rows = await listCollection<SettingDoc>(db, COLLECTIONS.SYSTEM_SETTINGS, {
    sortField: "key",
    sortDir: "asc",
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">System Settings</h1>
        <p className="text-sm text-slate-500">Configure global commission ranges, booking policy, payment mode, and video classrooms.</p>
      </div>
      <AdminSettingsClient
        adminId={profile.id}
        initialAvatarUrl={profile.avatar_url || ""}
        initialSettings={rows.map((r) => ({
          ...r,
          key: r.key || r.id,
          description: r.description ?? "",
        }))}
      />
    </div>
  );
}
