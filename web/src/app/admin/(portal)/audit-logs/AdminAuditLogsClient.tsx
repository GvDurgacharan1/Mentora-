"use client";

import React, { useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import type { AuditLog } from "@/types/database";

export function AdminAuditLogsClient({ logs }: { logs: AuditLog[] }) {
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [entityFilter, setEntityFilter] = useState("all");

  const entityTypes = useMemo(
    () => Array.from(new Set(logs.map((l) => l.entity_type))).sort(),
    [logs]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((l) => {
      if (roleFilter !== "all" && (l.actor_role || "system") !== roleFilter) return false;
      if (entityFilter !== "all" && l.entity_type !== entityFilter) return false;
      if (q) {
        const hay = `${l.action} ${l.entity_type} ${l.entity_id || ""} ${JSON.stringify(l.new_data || {})}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entityFilter, logs, query, roleFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search action, entity ID, or payload..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="all">All Actor Roles</option>
            <option value="admin">Admin</option>
            <option value="teacher">Teacher</option>
            <option value="student">Student</option>
            <option value="system">System</option>
          </select>
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="all">All Entities</option>
            {entityTypes.map((et) => (
              <option key={et} value={et}>
                {et}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/api/admin/reports/export?type=audit&format=pdf"
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
          >
            <Download className="h-3.5 w-3.5" /> Export PDF
          </a>
          <a
            href="/api/admin/reports/export?type=audit&format=xlsx"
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
              <th className="px-5 py-3.5">Timestamp</th>
              <th className="px-5 py-3.5">Action</th>
              <th className="px-5 py-3.5">Role</th>
              <th className="px-5 py-3.5">Entity</th>
              <th className="px-5 py-3.5">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((l) => (
              <tr key={l.id}>
                <td className="px-5 py-3 text-xs">{new Date(l.created_at).toLocaleString()}</td>
                <td className="px-5 py-3 font-mono text-xs font-bold">{l.action}</td>
                <td className="px-5 py-3 text-xs capitalize">{l.actor_role || "system"}</td>
                <td className="px-5 py-3 text-xs">
                  {l.entity_type} ({l.entity_id?.slice(0, 8) || "-"})
                </td>
                <td className="px-5 py-3 font-mono text-[11px] text-slate-500">
                  {JSON.stringify(l.new_data || {})}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
