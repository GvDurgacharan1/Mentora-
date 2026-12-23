import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listCollection } from "@/lib/firebase/serverStore";
import { NotificationsClient } from "@/components/workspace/NotificationsClient";
import type { NotificationItem } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentNotificationsPage() {
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const notifications = await listCollection<NotificationItem>(db, COLLECTIONS.NOTIFICATIONS, {
    filters: [{ field: "user_id", op: "==", value: profile.id }],
    sortField: "created_at",
    sortDir: "desc",
    limit: 100,
    useServerOrder: true,
  });

  return <NotificationsClient initialNotifications={notifications} />;
}
