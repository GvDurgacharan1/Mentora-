"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CreditCard, Download, History, Info, RefreshCw, XCircle } from "lucide-react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import {
  calculateCancellationPolicy,
  formatDateTimeInZone,
  formatTimeInZone,
  generateSlotsForDate,
  type BusySlot,
} from "@/lib/booking/slots";
import type { AvailabilitySlot, Booking, BookingEvent, Payment } from "@/types/database";

export function StudentBookingsClient({
  studentId,
  viewerTimezone = "UTC",
  initialBookings,
  paymentsByBooking,
}: {
  studentId: string;
  viewerTimezone?: string;
  initialBookings: Booking[];
  paymentsByBooking: Record<string, Payment>;
}) {
  const [bookings, setBookings] = useState<Booking[]>(initialBookings);
  const [payments, setPayments] = useState<Record<string, Payment>>(paymentsByBooking);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "rescheduled" | "completed" | "closed">("all");
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [historyByBookingId, setHistoryByBookingId] = useState<Record<string, BookingEvent[]>>({});
  const [historyLoadingId, setHistoryLoadingId] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const [rescheduleTarget, setRescheduleTarget] = useState<Booking | null>(null);
  const [reschedDate, setReschedDate] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [reschedAvailability, setReschedAvailability] = useState<AvailabilitySlot[]>([]);
  const [reschedBusy, setReschedBusy] = useState<BusySlot[]>([]);
  const [selectedNewIso, setSelectedNewIso] = useState("");
  const [slotsLoading, setSlotsLoading] = useState(false);

  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const displayZone = useMemo(() => {
    if (viewerTimezone && viewerTimezone !== "UTC") return viewerTimezone;
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  }, [viewerTimezone]);

  const toggleHistory = async (booking: Booking) => {
    if (expandedHistoryId === booking.id) {
      setExpandedHistoryId(null);
      return;
    }
    setExpandedHistoryId(booking.id);
    if (Object.prototype.hasOwnProperty.call(historyByBookingId, booking.id)) return;

    setHistoryLoadingId(booking.id);
    try {
      const response = await fetch(`/api/bookings/${encodeURIComponent(booking.id)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load booking history");
      setHistoryByBookingId((previous) => ({
        ...previous,
        [booking.id]: Array.isArray(data.bookingEvents) ? data.bookingEvents : [],
      }));
    } catch (error) {
      setBanner({
        type: "err",
        text: error instanceof Error ? error.message : "Could not load booking history",
      });
    } finally {
      setHistoryLoadingId((current) => current === booking.id ? null : current);
    }
  };

  useEffect(() => {
    const db = getFirebaseDb();
    if (!db) return;

    const bQ = query(collection(db, COLLECTIONS.BOOKINGS), where("student_id", "==", studentId));
    const unsubB = onSnapshot(bQ, (snapshot) => {
      const updatedMap = new Map(snapshot.docs.map((d) => [d.id, d.data() as Partial<Booking>]));
      setBookings((prev) =>
        prev.map((b) => {
          const fresh = updatedMap.get(b.id);
          return fresh ? { ...b, ...fresh } : b;
        })
      );
    }, () => {
      setBanner({ type: "err", text: "Live booking updates are unavailable. Refresh to reload your latest bookings." });
    });

    const pQ = query(collection(db, COLLECTIONS.PAYMENTS), where("student_id", "==", studentId));
    const unsubP = onSnapshot(pQ, (snapshot) => {
      const next: Record<string, Payment> = {};
      snapshot.docs.forEach((d) => {
        const pay = { id: d.id, ...d.data() } as Payment;
        if (pay.booking_id) next[pay.booking_id] = pay;
      });
      if (Object.keys(next).length > 0) {
        setPayments((prev) => ({ ...prev, ...next }));
      }
    }, () => {
      setBanner({ type: "err", text: "Live payment updates are unavailable. Your saved booking details remain visible." });
    });

    return () => {
      unsubB();
      unsubP();
    };
  }, [studentId]);

  const openRescheduleDialog = async (booking: Booking) => {
    setRescheduleTarget(booking);
    setSelectedNewIso("");
    const baseDate = booking.start_at.slice(0, 10);
    setReschedDate(baseDate);
    setSlotsLoading(true);

    try {
      const res = await fetch(`/api/teachers/${booking.teacher_id}/slots`);
      if (res.ok) {
        const data = await res.json();
        setReschedAvailability((data.availability as AvailabilitySlot[]) ?? []);
        const busy = ((data.busySlots as BusySlot[]) ?? []).filter(
          (slot) => slot.start_at !== booking.start_at
        );
        setReschedBusy(busy);
      }
    } finally {
      setSlotsLoading(false);
    }
  };

  const rescheduleSlots = useMemo(() => {
    if (!rescheduleTarget) return [];
    const hasRules = reschedAvailability.some((a) => !a.is_blocked);
    if (!hasRules) {
      const synthetic: AvailabilitySlot[] = ["09:00", "11:00", "14:00", "16:00", "18:00"].map((hhmm, idx) => ({
        id: `flex-${idx}`,
        teacher_id: rescheduleTarget.teacher_id,
        day_of_week: new Date(`${reschedDate}T00:00:00.000Z`).getUTCDay(),
        specific_date: reschedDate,
        start_time: `${hhmm}:00`,
        end_time: `${String(Number(hhmm.slice(0, 2)) + 2).padStart(2, "0")}:00:00`,
        timezone: "UTC",
        is_recurring: false,
        is_blocked: false,
        slot_duration_minutes: rescheduleTarget.duration_minutes,
      }));
      return generateSlotsForDate(
        reschedDate,
        [...synthetic, ...reschedAvailability.filter((a) => a.is_blocked)],
        reschedBusy,
        rescheduleTarget.duration_minutes,
        Date.now(),
        displayZone
      ).filter((s, idx, arr) => arr.findIndex((x) => x.startIso === s.startIso) === idx);
    }
    return generateSlotsForDate(
      reschedDate,
      reschedAvailability,
      reschedBusy,
      rescheduleTarget.duration_minutes,
      Date.now(),
      displayZone
    );
  }, [displayZone, reschedAvailability, reschedBusy, reschedDate, rescheduleTarget]);

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setLoadingId(cancelTarget.id);
    setBanner(null);
    const res = await fetch(`/api/bookings/${cancelTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel", reason: cancelReason || "Cancelled by student" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Cancellation failed" });
    } else {
      const updated = (data.booking || data) as Booking;
      setBookings((prev) =>
        prev.map((b) =>
          b.id === cancelTarget.id
            ? {
                ...b,
                status: "cancelled",
                cancellation_policy_applied: data.policy || updated.cancellation_policy_applied,
                refund_amount: data.refund_amount ?? updated.refund_amount,
              }
            : b
        )
      );
      const policyLabel =
        data.refund_percent !== undefined
          ? `${data.refund_percent}% refund policy applied`
          : updated.cancellation_policy_applied === "partial_50"
            ? "50% refund policy applied"
            : updated.cancellation_policy_applied === "no_refund"
              ? "no-refund policy applied"
              : "100% refund policy applied";
      setBanner({
        type: "ok",
        text: `Booking cancelled (${policyLabel}).`,
      });
    }
    setCancelTarget(null);
    setCancelReason("");
    setLoadingId(null);
  };

  const confirmReschedule = async () => {
    if (!rescheduleTarget || !selectedNewIso) return;
    setLoadingId(rescheduleTarget.id);
    setBanner(null);

    const existingDurationMs =
      new Date(rescheduleTarget.end_at).getTime() - new Date(rescheduleTarget.start_at).getTime();
    const durationMs =
      Number.isFinite(existingDurationMs) && existingDurationMs > 0
        ? existingDurationMs
        : Number(rescheduleTarget.duration_minutes || 60) * 60_000;
    const newEndIso = new Date(new Date(selectedNewIso).getTime() + durationMs).toISOString();

    const res = await fetch(`/api/bookings/${rescheduleTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reschedule",
        newStartAt: selectedNewIso,
        newEndAt: newEndIso,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Could not reschedule (slot conflict)." });
    } else {
      const updated = (data.booking || data) as Partial<Booking>;
      setBookings((prev) =>
        prev.map((b) =>
          b.id === rescheduleTarget.id
            ? {
                ...b,
                start_at: updated.start_at || selectedNewIso,
                end_at: updated.end_at || newEndIso,
                status: updated.status || "rescheduled",
              }
            : b
        )
      );
      setBanner({ type: "ok", text: "Reschedule request submitted! Teacher notified." });
    }
    setRescheduleTarget(null);
    setSelectedNewIso("");
    setLoadingId(null);
  };

  const filtered = useMemo(() => {
    return bookings.filter((b) => {
      if (statusFilter === "active") return ["pending", "confirmed"].includes(b.status);
      if (statusFilter === "rescheduled") return b.status === "rescheduled";
      if (statusFilter === "completed") return b.status === "completed";
      if (statusFilter === "closed") return ["cancelled", "rejected", "no_show"].includes(b.status);
      return true;
    });
  }, [bookings, statusFilter]);

  if (bookings.length === 0) {
    return (
      <EmptyState
        icon={CalendarCheck}
        title="No bookings found"
        description="Explore verified teachers and book your first tutoring session."
        action={
          <Link href="/student/find-teachers" className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white">
            Find Teachers
          </Link>
        }
      />
    );
  }

  const cancelPolicyPreview = cancelTarget
    ? calculateCancellationPolicy(
        cancelTarget.start_at,
        payments[cancelTarget.id]?.status === "paid" ? Number(cancelTarget.total_amount) : 0,
        "student"
      )
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", "All Bookings"],
            ["active", "Pending & Confirmed"],
            ["rescheduled", "Reschedule Requested"],
            ["completed", "Completed"],
            ["closed", "Cancelled / Rejected / No-show"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setStatusFilter(key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              statusFilter === key
                ? "bg-blue-700 text-white"
                : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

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

      <div className="space-y-3">
        {filtered.map((b) => {
          const pay = payments[b.id];
          const canModify = ["pending", "confirmed", "rescheduled"].includes(b.status);
          const events = [...(historyByBookingId[b.id] ?? b.booking_events ?? [])].sort((a, z) =>
            a.created_at.localeCompare(z.created_at)
          );
          const showHistory = expandedHistoryId === b.id;
          const historyLoaded = Object.prototype.hasOwnProperty.call(historyByBookingId, b.id);

          return (
            <div
              key={b.id}
              className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold">{b.subjects?.name || "Session"}</span>
                    <StatusBadge status={b.status} />
                    {pay && <StatusBadge status={`payment_${pay.status}`} />}
                    {b.booking_ref && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {b.booking_ref}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    Educator: <strong>{b.teacher?.full_name || "Teacher"}</strong> •{" "}
                    {formatDateTimeInZone(b.start_at, displayZone)} ({displayZone}) • {b.duration_minutes} mins •{" "}
                    <strong className="text-blue-700 dark:text-cyan-400">₹{Number(b.total_amount).toFixed(2)}</strong>
                  </div>
                  {(b.status === "cancelled" || b.status === "rejected" || b.cancellation_policy_applied) && (
                    <div className="mt-1 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200/70 bg-amber-50/70 px-3 py-1.5 text-[11px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                      <span className="font-bold">
                        Booking {b.status === "rejected" ? "Declined" : "Cancelled"}
                      </span>
                      {b.cancellation_policy_applied && (
                        <span>
                          • Policy: {b.cancellation_policy_applied.replace(/_/g, " ")} • Refund: ₹
                          {Number(b.refund_amount ?? 0).toFixed(2)}
                        </span>
                      )}
                      <Link href={`/teachers/${b.teacher_id}`} className="font-bold text-blue-700 underline dark:text-cyan-400">
                        Rebook Teacher
                      </Link>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleHistory(b)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <History className="h-3.5 w-3.5" /> {historyLoadingId === b.id ? "Loading history…" : `History${historyLoaded ? ` (${events.length})` : ""}`}
                  </button>
                  {(!pay || pay.status === "pending" || pay.status === "failed") && canModify && (
                    <Link
                      href={`/student/checkout/${b.id}`}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold text-white ${
                        pay?.status === "failed"
                          ? "bg-amber-600 hover:bg-amber-700"
                          : "bg-emerald-600 hover:bg-emerald-700"
                      }`}
                    >
                      <CreditCard className="h-3.5 w-3.5" />{" "}
                      {pay?.status === "failed" ? "Retry Payment" : "Pay / Checkout"}
                    </Link>
                  )}
                  {pay?.status === "paid" && (
                    <a
                      href={`/api/payments/${pay.id}/receipt`}
                      className="inline-flex items-center gap-1 rounded-xl border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-cyan-300 dark:hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" /> Receipt
                    </a>
                  )}
                  {canModify && (
                    <>
                      <button
                        type="button"
                        onClick={() => openRescheduleDialog(b)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() => setCancelTarget(b)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancel
                      </button>
                    </>
                  )}
                </div>
              </div>

              {showHistory && (
                <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <div className="font-bold text-slate-700 dark:text-slate-300">Booking History Timeline</div>
                  {historyLoadingId === b.id ? (
                    <p className="text-slate-400">Loading booking history…</p>
                  ) : events.length === 0 ? (
                    <p className="text-slate-400">Created {formatDateTimeInZone(b.created_at, displayZone)}</p>
                  ) : (
                    events.map((ev) => (
                      <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-950">
                        <div>
                          <span className="font-bold capitalize">{ev.event_type.replace("_", " ")}</span>{" "}
                          {ev.to_status && <span className="text-slate-500">→ {ev.to_status}</span>}
                          {ev.note && <span className="text-slate-500"> — {ev.note}</span>}
                        </div>
                        <span className="text-[11px] text-slate-400">{formatDateTimeInZone(ev.created_at, displayZone)}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Cancel Dialog with Live Cancellation Policy Calculation */}
      {cancelTarget && cancelPolicyPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <h3 className="text-lg font-bold">Confirm Cancellation</h3>
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-bold">Cancellation Policy Applied</div>
                <div>{cancelPolicyPreview.summary}</div>
              </div>
            </div>
            <input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Cancellation reason..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancelTarget(null)} className="rounded-xl px-4 py-2 text-xs font-semibold">
                Keep Booking
              </button>
              <button
                type="button"
                disabled={loadingId === cancelTarget.id}
                onClick={confirmCancel}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Availability-Validated Reschedule Dialog */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <h3 className="text-lg font-bold">Reschedule {rescheduleTarget.booking_ref || "Session"}</h3>
            <div>
              <label className="mb-1 block text-xs font-semibold">Select New Date</label>
              <input
                type="date"
                min={new Date().toISOString().slice(0, 10)}
                value={reschedDate}
                onChange={(e) => {
                  setReschedDate(e.target.value);
                  setSelectedNewIso("");
                }}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold">
                Open Slots ({displayZone})
              </label>
              {slotsLoading ? (
                <p className="text-xs text-slate-500">Loading real-time teacher availability...</p>
              ) : rescheduleSlots.some((s) => s.isAvailable) ? (
                <div className="grid max-h-44 grid-cols-2 gap-2 overflow-y-auto">
                  {rescheduleSlots.map((slot) => (
                    <button
                      key={slot.startIso}
                      type="button"
                      disabled={!slot.isAvailable}
                      onClick={() => setSelectedNewIso(slot.startIso)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs ${
                        !slot.isAvailable
                          ? "cursor-not-allowed bg-slate-50 text-slate-400 line-through dark:bg-slate-950"
                          : selectedNewIso === slot.startIso
                          ? "border-blue-600 bg-blue-50 font-bold text-blue-800 dark:bg-blue-950 dark:text-cyan-300"
                          : "border-slate-200 font-semibold dark:border-slate-700"
                      }`}
                    >
                      <div>{formatTimeInZone(slot.startIso, displayZone)}</div>
                      <div className="text-[10px] opacity-75">{slot.isAvailable ? slot.label : slot.conflictReason}</div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-amber-300 p-3 text-xs text-amber-800 dark:text-amber-200">
                  No open slots on {reschedDate}. Pick another date to move this session.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRescheduleTarget(null)} className="rounded-xl px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedNewIso || loadingId === rescheduleTarget.id}
                onClick={confirmReschedule}
                className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                Request Reschedule
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
