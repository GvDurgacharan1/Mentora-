import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { ProfileSettingsClient } from "@/components/workspace/ProfileSettingsClient";

export const dynamic = "force-dynamic";

export default async function TeacherSettingsPage() {
  const profile = await requireRole(["teacher", "admin"]);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Teacher Settings</h1>
        <p className="text-sm text-slate-500">Update timezone, display mode, and account credentials.</p>
      </div>
      <ProfileSettingsClient profile={profile} />
    </div>
  );
}
