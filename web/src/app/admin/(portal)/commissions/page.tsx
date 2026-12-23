import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateTeachers, listCollection } from "@/lib/firebase/serverStore";
import { AdminCommissionsClient } from "./AdminCommissionsClient";
import type { SubscriptionPlan, TeacherProfile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminCommissionsPage() {
  const profile = await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawTeachers, plans] = await Promise.all([
    listCollection<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, {
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<SubscriptionPlan>(db, COLLECTIONS.SUBSCRIPTION_PLANS, {
      sortField: "monthly_price_usd",
      sortDir: "asc",
    }),
  ]);

  const teachers = await hydrateTeachers(db, rawTeachers);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Commissions &amp; Subscription Plans</h1>
        <p className="text-sm text-slate-500">
          Configure platform commission percentages per educator and customize Free, Plus, and Premium plan pricing &amp; benefits.
        </p>
      </div>
      <AdminCommissionsClient
        adminId={profile.id}
        initialTeachers={teachers}
        initialPlans={plans}
      />
    </div>
  );
}
