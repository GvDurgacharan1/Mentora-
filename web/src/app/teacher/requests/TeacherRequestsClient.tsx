"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, Check, History, UserX, X } from "lucide-react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import { formatDateTimeInZone } from "@/lib/booking/slots";
import type { AvailabilitySlot, Booking } from "@/types/database";

export function TeacherRequestsClient({
  teacherId,
  viewerTimezone = "UTC",
  teacherAvailability = [],
  initialBookings,
}: {
  teacherId: string;
  viewerTimezone?: string;
  teacherAvailability?: AvailabilitySlot[];
  initialBookings: Booking[];
}) {
  const router = useRouter();
  const [bookings, setBookings] = useState<Booking[]>(initialBookings);
  const [filter, setFilter] = useState<"all" | "awaiting" | "confirmed" | "closed">("all");
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const displayZone = useMemo(() => {
    if (viewerTimezone && viewerTimezone !== "UTC") return viewerTimezone;
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  }, [viewerTimezone]);

  useEffect(() => {
    const db = getFirebaseDb();
    if (!db) return;

    const q = query(collection(db, COLLECTIONS.BOOKINGS), where("teacher_id", "==", teacherId));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setBookings((prev) => {
        const priorById = new Map(prev.map((booking) => [booking.id, booking]));
        const rows = snapshot.docs.map((document) => ({
          ...priorById.get(document.id),
          id: document.id,
          ...document.data(),
        } as Booking));
        if (rows.some((booking) => !priorById.has(booking.id))) {
          // Newly created requests need server hydration for student/subject names
          // and booking history before they are shown in this list.
          window.setTimeout(() => router.refresh(), 0);
        }
        return rows;
      });
    }, () => {
      setMsg("Live booking updates are unavailable. Refresh this page to reload requests.");
    });

    return () => {
      unsubscribe();
    };
  }, [teacherId, router]);

  const actOnBooking = async (bookingId: string, action: "confirm" | "reject" | "no_show") => {
    setLoadingId(bookingId);
    setMsg(null);
    const notes =
      action === "confirm"
        ? "Confirmed by educator"
        : action === "no_show"
        ? "Student did not attend the scheduled session"
        : "Slot unavailable";

    try {
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note: notes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(data.error || "Could not update this booking. Please try again.");
        return;
      }

      const nextStatus =
        action === "confirm" ? "confirmed" : action === "no_show" ? "no_show" : "rejected";
      setBookings((prev) =>
        prev.map((b) => (b.id === bookingId ? { ...b, ...(data.booking || {}), status: nextStatus } : b))
      );
      setMsg(
        action === "confirm"
          ? "Booking confirmed and live classroom created!"
          : action === "no_show"
          ? "Session marked as No-show and attendance recorded."
          : "Booking declined; any paid amount has been queued for refund."
      );
      router.refresh();
    } catch {
      setMsg("Could not reach the booking service. Check your connection and try again.");
    } finally {
      setLoadingId(null);
    }
  };

  const filtered = useMemo(() => {
    return bookings.filter((b) => {
      if (filter === "awaiting") return ["pending", "rescheduled"].includes(b.status);
      if (filter === "confirmed") return b.status === "confirmed";
      if (filter === "closed") return ["completed", "cancelled", "rejected", "no_show"].includes(b.status);
      return true;
    });
  }, [bookings, filter]);

  if (bookings.length === 0) {
    return (
      <EmptyState
        icon={CalendarCheck}
        title="No booking requests yet"
        description={`Students can book from your ${teacherAvailability.length} configured availability rules.`}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", "All Requests"],
            ["awaiting", "Awaiting Response / Reschedule"],
            ["confirmed", "Confirmed"],
            ["closed", "Completed / Closed"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              filter === key
                ? "bg-blue-700 text-white"
                : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {msg && (
        <div className="rounded-xl bg-blue-50 px-4 py-3 text-sm font-medium text-blue-800 dark:bg-blue-950/60 dark:text-cyan-300">
          {msg}
        </div>
      )}

      {filtered.map((b) => {
        const awaiting = b.status === "pending" || b.status === "rescheduled";
        const events = [...(b.booking_events ?? [])].sort((a, z) =>
          a.created_at.localeCompare(z.created_at)
        );
        const showHistory = expandedHistoryId === b.id;

        return (
          <div
            key={b.id}
            className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold">
                    {b.student?.full_name || b.student?.email || "Student"} — {b.subjects?.name}
                  </span>
                  <StatusBadge status={b.status} />
                  {b.booking_ref && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold dark:bg-slate-800">
                      {b.booking_ref}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  {formatDateTimeInZone(b.start_at, displayZone)} ({displayZone}) • {b.duration_minutes} mins • Net Payout:{" "}
                  <strong className="text-emerald-600">₹{Number(b.teacher_net_amount).toFixed(2)}</strong>
                </div>
                {b.student_notes && (
                  <p className="text-xs italic text-slate-500">Student notes: &ldquo;{b.student_notes}&rdquo;</p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setExpandedHistoryId(showHistory ? null : b.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <History className="h-3.5 w-3.5" /> History ({events.length})
                </button>
                {awaiting && (
                  <>
                    <button
                      type="button"
                      disabled={loadingId === b.id}
                      onClick={() => actOnBooking(b.id, "confirm")}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" /> Accept
                    </button>
                    <button
                      type="button"
                      disabled={loadingId === b.id}
                      onClick={() => actOnBooking(b.id, "reject")}
                      className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-4 py-2 text-xs font-bold text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
                    >
                      <X className="h-3.5 w-3.5" /> Decline
                    </button>
                  </>
                )}
                {b.status === "confirmed" && (
                  <button
                    type="button"
                    disabled={loadingId === b.id}
                    onClick={() => actOnBooking(b.id, "no_show")}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                  >
                    <UserX className="h-3.5 w-3.5" /> Mark No-show
                  </button>
                )}
              </div>
            </div>

            {showHistory && (
              <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <div className="font-bold text-slate-700 dark:text-slate-300">Booking History Timeline</div>
                {events.length === 0 ? (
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
  );
}
