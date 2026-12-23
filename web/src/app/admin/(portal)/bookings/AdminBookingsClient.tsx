"use client";

import React, { useMemo, useState } from "react";
import { Download, Eye, Search, ShieldAlert, X } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import type { Booking, Complaint, Payment } from "@/types/database";

interface RefundMini {
  id: string;
  booking_id: string;
  payment_id: string;
  amount: number;
  reason: string;
  status: string;
  created_at: string;
}

export function AdminBookingsClient({
  initialBookings,
  teachers,
  initialPayments,
  initialRefunds,
  initialComplaints,
}: {
  initialBookings: Booking[];
  teachers: Array<{ id: string; full_name: string; email: string }>;
  initialPayments: Payment[];
  initialRefunds: RefundMini[];
  initialComplaints: Complaint[];
}) {
  const [bookings, setBookings] = useState(initialBookings);
  const [payments, setPayments] = useState(initialPayments);
  const [refunds, setRefunds] = useState(initialRefunds);
  const [complaints, setComplaints] = useState(initialComplaints);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [teacherFilter, setTeacherFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [refundPct, setRefundPct] = useState(100);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const payByBooking = useMemo(
    () => new Map(payments.map((p) => [p.booking_id, p])),
    [payments]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (teacherFilter !== "all" && b.teacher_id !== teacherFilter) return false;
      if (dateFrom && b.start_at.slice(0, 10) < dateFrom) return false;
      if (dateTo && b.start_at.slice(0, 10) > dateTo) return false;
      if (q) {
        const hay = [
          b.booking_ref || "",
          b.subjects?.name || "",
          b.student?.full_name || "",
          b.teacher?.full_name || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, dateFrom, dateTo, query, statusFilter, teacherFilter]);

  const activeBooking = useMemo(
    () => bookings.find((b) => b.id === selectedId) ?? null,
    [bookings, selectedId]
  );
  const activePayment = activeBooking ? payByBooking.get(activeBooking.id) ?? null : null;
  const activeRefund = activeBooking
    ? refunds.find((r) => r.booking_id === activeBooking.id) ?? null
    : null;
  const activeComplaints = activeBooking
    ? complaints.filter((c) => c.booking_id === activeBooking.id)
    : [];

  const handleAdminCancel = async (bookingId: string) => {
    setBusy(true);
    setBanner(null);
    const res = await fetch("/api/admin/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "admin_cancel",
        bookingId,
        reason: cancelReason.trim() || "Cancelled by MENTORA administrator",
        refundPercent: refundPct,
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Cancellation failed" });
      return;
    }
    if (data.booking) {
      setBookings((prev) =>
        prev.map((b) => (b.id === bookingId ? { ...b, ...data.booking } : b))
      );
    }
    setBanner({ type: "ok", text: "Booking cancelled by admin and participants notified." });
    setCancelReason("");
  };

  const handleRefundDecision = async (refundId: string, approve: boolean) => {
    setBusy(true);
    setBanner(null);
    const res = await fetch("/api/admin/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: approve ? "approve_refund" : "reject_refund",
        refundId,
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Refund update failed" });
      return;
    }
    if (data.refund) {
      setRefunds((prev) => prev.map((r) => (r.id === refundId ? data.refund : r)));
    }
    if (data.payment) {
      setPayments((prev) =>
        prev.map((p) => (p.id === data.payment.id ? { ...p, ...data.payment } : p))
      );
    }
    setBanner({
      type: "ok",
      text: approve ? "Refund approved and ledger synchronized." : "Refund request declined.",
    });
  };

  const investigateComplaint = async (
    complaintId: string,
    status: "investigating" | "resolved" | "dismissed"
  ) => {
    setBusy(true);
    const res = await fetch("/api/admin/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "investigate_complaint",
        complaintId,
        status,
        resolutionNotes: `Updated in Booking Dispute View (${status})`,
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (res.ok && data.complaint) {
      setComplaints((prev) =>
        prev.map((c) => (c.id === complaintId ? { ...c, ...data.complaint } : c))
      );
      setBanner({ type: "ok", text: `Complaint status updated to ${status}.` });
    }
  };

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

      {/* Multi-Facet Filters & Export */}
      <div className="grid gap-3 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Booking ref, student, teacher, subject..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="rescheduled">Rescheduled</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
          <option value="rejected">Rejected</option>
          <option value="no_show">No-Show</option>
        </select>
        <select
          value={teacherFilter}
          onChange={(e) => setTeacherFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="all">All Teachers</option>
          {teachers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.full_name || t.email}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          title="Scheduled From Date"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        />
        <div className="flex gap-2">
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="Scheduled To Date"
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          <a
            href="/api/admin/reports/export?type=bookings&format=pdf"
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
            title="Export Bookings PDF"
          >
            <Download className="h-3.5 w-3.5" /> PDF
          </a>
          <a
            href="/api/admin/reports/export?type=bookings&format=xlsx"
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-blue-700 px-2.5 py-2 text-xs font-bold text-white hover:bg-blue-800"
            title="Export Bookings Excel"
          >
            <Download className="h-3.5 w-3.5" /> Excel
          </a>
        </div>
      </div>

      {/* Bookings Table */}
      <div className="overflow-x-auto rounded-2xl border border-blue-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase text-slate-500 dark:border-slate-800">
            <tr>
              <th className="px-5 py-3.5">Ref &amp; Subject</th>
              <th className="px-5 py-3.5">Student</th>
              <th className="px-5 py-3.5">Teacher</th>
              <th className="px-5 py-3.5">Scheduled</th>
              <th className="px-5 py-3.5">Amount &amp; Pay</th>
              <th className="px-5 py-3.5">Status</th>
              <th className="px-5 py-3.5 text-right">Manage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((b) => {
              const pay = payByBooking.get(b.id);
              const hasRefund = refunds.some((r) => r.booking_id === b.id && r.status === "pending");
              const hasComplaint = complaints.some((c) => c.booking_id === b.id && c.status !== "resolved");
              return (
                <tr key={b.id}>
                  <td className="px-5 py-3.5">
                    <div className="font-semibold">{b.subjects?.name || "Session"}</div>
                    <div className="font-mono text-[11px] text-slate-400">
                      {b.booking_ref || b.id.slice(0, 8)}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-xs">{b.student?.full_name || "Student"}</td>
                  <td className="px-5 py-3.5 text-xs">{b.teacher?.full_name || "Teacher"}</td>
                  <td className="px-5 py-3.5 text-xs">
                    {new Date(b.start_at).toLocaleString()}
                  </td>
                  <td className="px-5 py-3.5 text-xs">
                    <div className="font-bold">₹{Number(b.total_amount).toFixed(2)}</div>
                    {pay && <div className="text-[11px] text-slate-500">{pay.status}</div>}
                  </td>
                  <td className="px-5 py-3.5 space-y-1">
                    <StatusBadge status={b.status} />
                    {hasRefund && (
                      <div className="text-[10px] font-bold text-amber-600">Refund Requested</div>
                    )}
                    {hasComplaint && (
                      <div className="text-[10px] font-bold text-rose-600">Open Complaint</div>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedId(b.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" /> Inspect
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Booking Details, Complaint Investigation & Cancellation/Refund Drawer */}
      {activeBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-blue-100 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="text-lg font-extrabold">
                  Booking {activeBooking.booking_ref || activeBooking.id.slice(0, 8)}
                </h3>
                <p className="text-xs text-slate-500">
                  {activeBooking.subjects?.name} • {activeBooking.duration_minutes} mins
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="grid gap-3 rounded-2xl bg-[#F0F7FF] p-4 sm:grid-cols-2 dark:bg-slate-950">
                <div>
                  <div className="text-slate-500">Student</div>
                  <div className="font-bold">{activeBooking.student?.full_name}</div>
                </div>
                <div>
                  <div className="text-slate-500">Educator</div>
                  <div className="font-bold">{activeBooking.teacher?.full_name}</div>
                </div>
                <div>
                  <div className="text-slate-500">Scheduled Start</div>
                  <div className="font-bold">
                    {new Date(activeBooking.start_at).toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Booking Status / Amount</div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={activeBooking.status} />
                    <strong>₹{Number(activeBooking.total_amount).toFixed(2)}</strong>
                  </div>
                </div>
              </div>

              {activePayment && (
                <div className="rounded-2xl border border-slate-100 p-4 dark:border-slate-800">
                  <div className="font-bold text-slate-700 dark:text-slate-300">
                    Payment Record ({activePayment.receipt_number || activePayment.id.slice(0, 8)})
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {activePayment.provider.toUpperCase()} • Net Teacher: ₹
                      {Number(activePayment.teacher_payout).toFixed(2)} • Fee: ₹
                      {Number(activePayment.platform_fee).toFixed(2)}
                    </span>
                    <StatusBadge status={activePayment.status} />
                  </div>
                </div>
              )}

              {activeRefund && (
                <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900/50 dark:bg-amber-950/30">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">
                      Refund Request: ₹{Number(activeRefund.amount).toFixed(2)}
                    </span>
                    <StatusBadge status={activeRefund.status} />
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{activeRefund.reason}</p>
                  {activeRefund.status === "pending" && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRefundDecision(activeRefund.id, true)}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white"
                      >
                        Approve &amp; Refund
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRefundDecision(activeRefund.id, false)}
                        className="rounded-lg border border-red-200 px-3 py-1.5 font-bold text-red-600"
                      >
                        Reject Refund
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeComplaints.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50/50 p-4 dark:border-rose-900/50 dark:bg-rose-950/20">
                  <div className="flex items-center gap-1.5 font-bold text-rose-700 dark:text-rose-300">
                    <ShieldAlert className="h-4 w-4" /> Linked Complaints ({activeComplaints.length})
                  </div>
                  {activeComplaints.map((c) => (
                    <div key={c.id} className="space-y-1.5 border-t border-rose-100 pt-2 dark:border-rose-900/30">
                      <div className="flex justify-between">
                        <strong>{c.subject}</strong>
                        <StatusBadge status={c.status} />
                      </div>
                      <p>{c.description}</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => investigateComplaint(c.id, "investigating")}
                          className="rounded bg-white px-2.5 py-1 font-bold text-slate-700 border"
                        >
                          Investigate
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => investigateComplaint(c.id, "resolved")}
                          className="rounded bg-emerald-600 px-2.5 py-1 font-bold text-white"
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {["pending", "confirmed", "rescheduled"].includes(activeBooking.status) && (
                <div className="space-y-2 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                  <div className="font-bold">Administrative Cancellation &amp; Refund Override</div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Cancellation reason (sent to student & teacher)..."
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                    />
                    <select
                      value={refundPct}
                      onChange={(e) => setRefundPct(Number(e.target.value))}
                      className="rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value={100}>100% Refund</option>
                      <option value={50}>50% Refund</option>
                      <option value={0}>0% Refund</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAdminCancel(activeBooking.id)}
                    className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    Cancel Session &amp; Queue Refund
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
