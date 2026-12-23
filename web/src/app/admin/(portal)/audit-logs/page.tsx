import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listCollection } from "@/lib/firebase/serverStore";
import { AdminAuditLogsClient } from "./AdminAuditLogsClient";
import type { AuditLog } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage() {
  await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const logs = await listCollection<AuditLog>(db, COLLECTIONS.AUDIT_LOGS, {
    sortField: "created_at",
    sortDir: "desc",
    limit: 150,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Security Audit Logs</h1>
        <p className="text-sm text-slate-500">
          Searchable, filterable trail of teacher verifications, account governance, refunds, payouts, and report exports.
        </p>
      </div>
      <AdminAuditLogsClient logs={logs} />
    </div>
  );
}
