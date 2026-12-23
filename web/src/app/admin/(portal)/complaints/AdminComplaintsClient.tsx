"use client";

import React, { useMemo, useState } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import type { Complaint } from "@/types/database";

export function AdminComplaintsClient({
  initialComplaints,
}: {
  adminId?: string;
  initialComplaints: Complaint[];
}) {
  const [complaints, setComplaints] = useState(initialComplaints);
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const filtered = useMemo(() => {
    return complaints.filter((c) => {
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (categoryFilter !== "all" && c.category !== categoryFilter) return false;
      return true;
    });
  }, [categoryFilter, complaints, statusFilter]);

  const updateStatus = async (c: Complaint, status: "investigating" | "resolved" | "dismissed") => {
    setBusyId(c.id);
    setBanner(null);
    const resolutionNotes =
      notesMap[c.id]?.trim() || c.resolution_notes || `Marked ${status} by administrator`;

    const res = await fetch("/api/admin/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "complaint_update",
        complaintId: c.id,
        status,
        resolutionNotes,
      }),
    });
    const data = await res.json();
    setBusyId(null);

    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Could not update complaint" });
      return;
    }

    setComplaints((prev) =>
      prev.map((x) => (x.id === c.id ? { ...x, status, resolution_notes: resolutionNotes } : x))
    );
    setBanner({ type: "ok", text: `Complaint marked ${status} and reporter notified.` });
  };

  return (
    <div className="space-y-4">
      {banner && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium ${
            banner.type === "ok"
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              : "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
          }`}
        >
          {banner.text}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="all">All Statuses ({complaints.length})</option>
          <option value="open">Open</option>
          <option value="investigating">Investigating</option>
          <option value="resolved">Resolved</option>
          <option value="dismissed">Dismissed</option>
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="all">All Categories</option>
          <option value="payment">Payment</option>
          <option value="scheduling">Scheduling</option>
          <option value="conduct">Conduct</option>
          <option value="technical">Technical</option>
          <option value="other">Other</option>
        </select>
      </div>

      {filtered.map((c) => (
        <div
          key={c.id}
          className="space-y-3 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-base font-bold">{c.subject}</div>
              <div className="text-xs text-slate-500">
                Reporter: {c.reporter?.full_name || c.reporter?.email || "User"} • Category:{" "}
                <strong className="uppercase">{c.category}</strong> •{" "}
                {new Date(c.created_at).toLocaleString()}
              </div>
            </div>
            <StatusBadge status={c.status} />
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300">{c.description}</p>
          <div className="flex flex-wrap gap-2">
            <input
              value={notesMap[c.id] ?? c.resolution_notes ?? ""}
              onChange={(e) => setNotesMap((p) => ({ ...p, [c.id]: e.target.value }))}
              placeholder="Admin investigation & resolution notes..."
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              disabled={busyId === c.id}
              onClick={() => updateStatus(c, "investigating")}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold hover:bg-slate-50 dark:border-slate-700"
            >
              Investigate
            </button>
            <button
              type="button"
              disabled={busyId === c.id}
              onClick={() => updateStatus(c, "resolved")}
              className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Resolve
            </button>
            <button
              type="button"
              disabled={busyId === c.id}
              onClick={() => updateStatus(c, "dismissed")}
              className="rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 dark:border-red-900"
            >
              Dismiss
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
