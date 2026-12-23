"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, Download, Eye, Search, ShieldAlert, X } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import type { Complaint, Profile } from "@/types/database";

interface InspectedDetails {
  profile: Profile & { mfa_enabled?: boolean };
  studentProfile: {
    grade_level: string;
    course: string;
    academic_year: string;
    school_or_institution: string;
    preferred_subjects: string[];
    total_sessions_completed: number;
    total_learning_minutes: number;
    streak_days: number;
  } | null;
  teacherProfile: {
    headline: string;
    bio: string;
    primary_qualification: string;
    years_experience: number;
    hourly_rate: number;
    commission_rate: number;
    rating_avg: number;
    review_count: number;
    total_students: number;
    total_sessions: number;
    verification_status: string;
    teaching_mode: string;
  } | null;
  bookingCount: number;
  relatedReports: Complaint[];
}

export function AdminUsersClient({
  currentAdminId,
  initialUsers,
  initialReports,
}: {
  currentAdminId: string;
  initialUsers: Profile[];
  initialReports: Complaint[];
}) {
  const [users, setUsers] = useState<Profile[]>(initialUsers);
  const [reports, setReports] = useState<Complaint[]>(initialReports);
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [inspected, setInspected] = useState<InspectedDetails | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  const updateAccountStatus = async (userId: string, nextStatus: Profile["status"], reason?: string) => {
    setBusyId(userId);
    setBanner(null);
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, status: nextStatus, reason }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Could not update user status" });
    } else {
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, status: nextStatus } : u))
      );
      if (inspected?.profile.id === userId) {
        setInspected((prev) => (prev ? { ...prev, profile: { ...prev.profile, status: nextStatus } } : null));
      }
      setBanner({ type: "ok", text: `Account status updated to ${nextStatus.replace("_", " ")}.` });
    }
    setBusyId(null);
  };

  const inspectUser = async (userId: string) => {
    setInspectLoading(true);
    setInspected(null);
    const res = await fetch(`/api/admin/users?userId=${encodeURIComponent(userId)}`);
    const data = await res.json();
    setInspectLoading(false);
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Could not load user profile" });
      return;
    }
    setInspected(data as InspectedDetails);
  };

  const resolveReport = async (complaintId: string, status: "investigating" | "resolved" | "dismissed") => {
    setBusyId(complaintId);
    const res = await fetch("/api/admin/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "complaint_update",
        complaintId,
        status,
        resolutionNotes: `Reviewed in User Governance (${status})`,
      }),
    });
    const data = await res.json();
    if (res.ok && data.complaint) {
      setReports((prev) => prev.map((r) => (r.id === complaintId ? { ...r, ...data.complaint } : r)));
      setBanner({ type: "ok", text: `Account report marked ${status}.` });
    } else {
      setBanner({ type: "err", text: data.error || "Report update failed" });
    }
    setBusyId(null);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter !== "all" && u.status !== statusFilter) return false;
      if (
        q &&
        !(u.full_name || "").toLowerCase().includes(q) &&
        !(u.email || "").toLowerCase().includes(q) &&
        !(u.username || "").toLowerCase().includes(q) &&
        !(u.phone || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [query, roleFilter, statusFilter, users]);

  return (
    <div className="space-y-6">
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

      {/* Search & Multi-Facet Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, email, or phone..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="all">All Roles</option>
            <option value="student">Students</option>
            <option value="teacher">Teachers</option>
            <option value="admin">Admins</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="pending_verification">Pending Verification</option>
            <option value="suspended">Suspended</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/api/admin/reports/export?type=users&format=pdf"
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
          >
            <Download className="h-3.5 w-3.5" /> Export PDF
          </a>
          <a
            href="/api/admin/reports/export?type=users&format=xlsx"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800"
          >
            <Download className="h-3.5 w-3.5" /> Export Excel
          </a>
        </div>
      </div>

      {/* Users Table */}
      <div className="overflow-x-auto rounded-2xl border border-blue-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase text-slate-500 dark:border-slate-800">
            <tr>
              <th className="px-5 py-3.5">User</th>
              <th className="px-5 py-3.5">Role</th>
              <th className="px-5 py-3.5">Status</th>
              <th className="px-5 py-3.5">Joined</th>
              <th className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((u) => (
              <tr key={u.id}>
                <td className="px-5 py-3.5">
                  <div className="font-bold">{u.full_name || "Unnamed"}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </td>
                <td className="px-5 py-3.5">
                  <StatusBadge status={u.role} />
                </td>
                <td className="px-5 py-3.5">
                  <StatusBadge status={u.status} />
                </td>
                <td className="px-5 py-3.5 text-xs">
                  {new Date(u.created_at).toLocaleDateString()}
                </td>
                <td className="px-5 py-3.5 text-right">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => inspectUser(u.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" /> Profile
                    </button>
                    {u.id !== currentAdminId && u.role !== "admin" && (
                      <select
                        disabled={busyId === u.id}
                        value={u.status}
                        onChange={(e) =>
                          updateAccountStatus(u.id, e.target.value as Profile["status"])
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value="active">Active</option>
                        <option value="pending_verification">Pending Verify</option>
                        <option value="suspended">Suspended</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Account Reports & Complaints Review */}
      <div className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <ShieldAlert className="h-5 w-5 text-amber-600" /> Account Reports &amp; Safety Queue ({reports.length})
        </h2>
        {reports.length === 0 ? (
          <p className="text-sm text-slate-500">No account or conduct reports submitted.</p>
        ) : (
          reports.map((rep) => (
            <div
              key={rep.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-4 dark:border-slate-800"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{rep.subject}</span>
                  <StatusBadge status={rep.status} />
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] uppercase dark:bg-slate-800">
                    {rep.category}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{rep.description}</p>
                <div className="text-[11px] text-slate-500">
                  Reporter: {rep.reporter?.full_name || rep.reporter?.email || "User"}
                  {rep.reported_user ? ` • Reported Account: ${rep.reported_user.full_name} (${rep.reported_user.status})` : ""}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {rep.reported_user_id && rep.reported_user?.status !== "suspended" && (
                  <button
                    type="button"
                    disabled={busyId === rep.reported_user_id}
                    onClick={() =>
                      updateAccountStatus(
                        rep.reported_user_id!,
                        "suspended",
                        `Suspended following report: ${rep.subject}`
                      )
                    }
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    Suspend Reported User
                  </button>
                )}
                {rep.status !== "resolved" && (
                  <button
                    type="button"
                    disabled={busyId === rep.id}
                    onClick={() => resolveReport(rep.id, "resolved")}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    Resolve
                  </button>
                )}
                {rep.status === "open" && (
                  <button
                    type="button"
                    disabled={busyId === rep.id}
                    onClick={() => resolveReport(rep.id, "dismissed")}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold dark:border-slate-700"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Inspect User Profile Modal */}
      {(inspectLoading || inspected) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-blue-100 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-lg font-extrabold">User Profile Inspection</h3>
              <button
                type="button"
                onClick={() => {
                  setInspected(null);
                  setInspectLoading(false);
                }}
                className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {inspectLoading ? (
              <p className="py-8 text-center text-sm text-slate-500">Loading verified account profile...</p>
            ) : inspected ? (
              <div className="space-y-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F0F7FF] p-4 dark:bg-slate-950">
                  <div>
                    <div className="text-base font-extrabold">{inspected.profile.full_name || "Unnamed"}</div>
                    <div className="text-xs text-slate-500">
                      {inspected.profile.email} • Timezone: {inspected.profile.timezone} • MFA:{" "}
                      {inspected.profile.mfa_enabled ? "Enabled" : "Off"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={inspected.profile.role} />
                    <StatusBadge status={inspected.profile.status} />
                  </div>
                </div>

                {inspected.studentProfile && (
                  <div className="rounded-2xl border border-slate-100 p-4 text-xs space-y-1.5 dark:border-slate-800">
                    <div className="font-bold text-blue-700 dark:text-cyan-400">Student Academic Record</div>
                    <div>Institution: {inspected.studentProfile.school_or_institution || "—"}</div>
                    <div>
                      Level / Course: {inspected.studentProfile.grade_level} • {inspected.studentProfile.course || "General"} ({inspected.studentProfile.academic_year || "N/A"})
                    </div>
                    <div>
                      Completed Sessions: <strong>{inspected.studentProfile.total_sessions_completed}</strong> • Learning Minutes: <strong>{inspected.studentProfile.total_learning_minutes}</strong> • Streak: {inspected.studentProfile.streak_days}d
                    </div>
                  </div>
                )}

                {inspected.teacherProfile && (
                  <div className="rounded-2xl border border-slate-100 p-4 text-xs space-y-1.5 dark:border-slate-800">
                    <div className="font-bold text-blue-700 dark:text-cyan-400">Teacher Credentials &amp; Performance</div>
                    <div>{inspected.teacherProfile.headline}</div>
                    <div>
                      Qualification: {inspected.teacherProfile.primary_qualification || "—"} • {inspected.teacherProfile.years_experience} yrs exp • Mode: {inspected.teacherProfile.teaching_mode}
                    </div>
                    <div>
                      Rate: ₹{Number(inspected.teacherProfile.hourly_rate).toFixed(2)}/hr • Commission: {inspected.teacherProfile.commission_rate}% • Rating: {Number(inspected.teacherProfile.rating_avg).toFixed(1)}★ ({inspected.teacherProfile.review_count})
                    </div>
                  </div>
                )}

                <div className="text-xs text-slate-600 dark:text-slate-400">
                  Total Platform Bookings Involved: <strong>{inspected.bookingCount}</strong>
                </div>

                {inspected.relatedReports.length > 0 && (
                  <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/50 p-4 text-xs dark:border-amber-900/50 dark:bg-amber-950/20">
                    <div className="flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="h-4 w-4" /> Related Account Reports ({inspected.relatedReports.length})
                    </div>
                    {inspected.relatedReports.map((r) => (
                      <div key={r.id} className="flex justify-between gap-2">
                        <span>{r.subject} — {r.description}</span>
                        <StatusBadge status={r.status} />
                      </div>
                    ))}
                  </div>
                )}

                {inspected.profile.id !== currentAdminId && inspected.profile.role !== "admin" && (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => updateAccountStatus(inspected.profile.id, "active")}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
                    >
                      Activate Account
                    </button>
                    <button
                      type="button"
                      onClick={() => updateAccountStatus(inspected.profile.id, "suspended", "Suspended by admin review")}
                      className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white"
                    >
                      Suspend Account
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
