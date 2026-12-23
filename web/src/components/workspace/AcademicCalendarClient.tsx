"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe2,
  List,
  Video,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import { formatDateTimeInZone, formatTimeInZone } from "@/lib/booking/slots";
import type { AvailabilitySlot, Booking } from "@/types/database";

const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TIMEZONE_OPTIONS = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

function toZoneDateKey(iso: string, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(iso));
    const y = parts.find((p) => p.type === "year")?.value ?? "2026";
    const m = parts.find((p) => p.type === "month")?.value ?? "01";
    const d = parts.find((p) => p.type === "day")?.value ?? "01";
    return `${y}-${m}-${d}`;
  } catch {
    return iso.slice(0, 10);
  }
}

export function AcademicCalendarClient({
  role,
  bookings,
  availability = [],
  classByBookingId = {},
  defaultTimezone = "UTC",
}: {
  role: "student" | "teacher";
  bookings: Booking[];
  availability?: AvailabilitySlot[];
  classByBookingId?: Record<string, string>;
  defaultTimezone?: string;
}) {
  const initialTz = useMemo(() => {
    if (defaultTimezone && defaultTimezone !== "UTC") return defaultTimezone;
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  }, [defaultTimezone]);

  const [timeZone, setTimeZone] = useState(initialTz);
  const [viewMode, setViewMode] = useState<"month" | "agenda">("month");
  const today = new Date();
  const [cursorYear, setCursorYear] = useState(today.getUTCFullYear());
  const [cursorMonth, setCursorMonth] = useState(today.getUTCMonth()); // 0-indexed
  const [selectedDayKey, setSelectedDayKey] = useState(() =>
    toZoneDateKey(today.toISOString(), initialTz)
  );

  const tzChoices = useMemo(() => {
    return Array.from(new Set([initialTz, ...TIMEZONE_OPTIONS]));
  }, [initialTz]);

  const bookingsByDay = useMemo(() => {
    const map: Record<string, Booking[]> = {};
    bookings.forEach((b) => {
      const key = toZoneDateKey(b.start_at, timeZone);
      if (!map[key]) map[key] = [];
      map[key].push(b);
    });
    return map;
  }, [bookings, timeZone]);

  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(Date.UTC(cursorYear, cursorMonth, 1));
    const startWeekday = firstOfMonth.getUTCDay();
    const daysInMonth = new Date(Date.UTC(cursorYear, cursorMonth + 1, 0)).getUTCDate();

    const cells: Array<{ key: string | null; dayNum: number | null; dow: number }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ key: null, dayNum: null, dow: i });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${cursorYear}-${String(cursorMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const dow = new Date(Date.UTC(cursorYear, cursorMonth, d)).getUTCDay();
      cells.push({ key, dayNum: d, dow });
    }
    return cells;
  }, [cursorMonth, cursorYear]);

  const prevMonth = () => {
    if (cursorMonth === 0) {
      setCursorYear((y) => y - 1);
      setCursorMonth(11);
    } else {
      setCursorMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (cursorMonth === 11) {
      setCursorYear((y) => y + 1);
      setCursorMonth(0);
    } else {
      setCursorMonth((m) => m + 1);
    }
  };

  const jumpToday = () => {
    const now = new Date();
    setCursorYear(now.getUTCFullYear());
    setCursorMonth(now.getUTCMonth());
    setSelectedDayKey(toZoneDateKey(now.toISOString(), timeZone));
  };

  const selectedDayBookings = bookingsByDay[selectedDayKey] ?? [];
  const selectedDow = new Date(`${selectedDayKey}T12:00:00.000Z`).getUTCDay();
  const dayAvailability = availability.filter(
    (s) =>
      (!s.is_recurring && s.specific_date === selectedDayKey) ||
      (s.is_recurring && s.day_of_week === selectedDow)
  );

  const monthTitle = new Date(Date.UTC(cursorYear, cursorMonth, 1)).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  const baseActionPath = role === "teacher" ? "/teacher" : "/student";

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={prevMonth}
            aria-label="Previous month"
            className="rounded-xl border border-slate-200 p-2 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-36 text-center text-sm font-extrabold">{monthTitle}</span>
          <button
            type="button"
            onClick={nextMonth}
            aria-label="Next month"
            className="rounded-xl border border-slate-200 p-2 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={jumpToday}
            className="rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 dark:bg-blue-950 dark:text-cyan-300"
          >
            Today
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">
            <Globe2 className="h-3.5 w-3.5 text-blue-600" />
            <select
              aria-label="Display timezone"
              value={timeZone}
              onChange={(e) => setTimeZone(e.target.value)}
              className="bg-transparent font-semibold outline-none dark:bg-slate-900"
            >
              {tzChoices.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div className="flex rounded-xl border border-slate-200 p-0.5 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode("month")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold ${
                viewMode === "month"
                  ? "bg-blue-700 text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <CalendarIcon className="h-3.5 w-3.5" /> Month
            </button>
            <button
              type="button"
              onClick={() => setViewMode("agenda")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold ${
                viewMode === "agenda"
                  ? "bg-blue-700 text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <List className="h-3.5 w-3.5" /> Agenda
            </button>
          </div>
        </div>
      </div>

      {viewMode === "month" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Calendar Grid */}
          <div className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
            <div className="mb-2 grid grid-cols-7 gap-1 text-center text-xs font-bold text-slate-400">
              {WEEKDAY_HEADERS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {calendarDays.map((cell, idx) => {
                if (!cell.key || !cell.dayNum) {
                  return <div key={`blank-${idx}`} className="h-20 rounded-xl bg-slate-50/40 dark:bg-slate-950/30" />;
                }
                const dayBookings = bookingsByDay[cell.key] ?? [];
                const isSelected = selectedDayKey === cell.key;
                const hasTeacherWindow =
                  role === "teacher" &&
                  availability.some(
                    (a) =>
                      !a.is_blocked &&
                      ((!a.is_recurring && a.specific_date === cell.key) ||
                        (a.is_recurring && a.day_of_week === cell.dow))
                  );
                const hasBlockedWindow =
                  role === "teacher" &&
                  availability.some(
                    (a) =>
                      a.is_blocked &&
                      ((!a.is_recurring && a.specific_date === cell.key) ||
                        (a.is_recurring && a.day_of_week === cell.dow))
                  );

                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => setSelectedDayKey(cell.key!)}
                    className={`flex h-20 flex-col items-start justify-between rounded-xl border p-2 text-left transition ${
                      isSelected
                        ? "border-blue-600 bg-blue-50 ring-2 ring-blue-600/20 dark:bg-blue-950/60"
                        : "border-slate-100 hover:border-blue-200 dark:border-slate-800 dark:hover:border-slate-700"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={`text-xs font-bold ${
                          isSelected ? "text-blue-700 dark:text-cyan-300" : "text-slate-800 dark:text-slate-200"
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      <div className="flex gap-1">
                        {hasTeacherWindow && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" title="Open hours" />}
                        {hasBlockedWindow && <span className="h-1.5 w-1.5 rounded-full bg-red-500" title="Blocked exception" />}
                      </div>
                    </div>

                    <div className="w-full space-y-0.5 overflow-hidden">
                      {dayBookings.slice(0, 2).map((b) => (
                        <div
                          key={b.id}
                          className={`truncate rounded px-1 py-0.5 text-[10px] font-semibold ${
                            b.status === "confirmed"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : b.status === "cancelled" || b.status === "rejected" || b.status === "no_show"
                              ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                              : "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-cyan-300"
                          }`}
                        >
                          {formatTimeInZone(b.start_at, timeZone)} {b.subjects?.name}
                        </div>
                      ))}
                      {dayBookings.length > 2 && (
                        <div className="text-[10px] font-bold text-slate-400">+{dayBookings.length - 2} more</div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day Inspector */}
          <div className="space-y-4 rounded-3xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-base font-extrabold">{selectedDayKey}</h2>
                <p className="text-xs text-slate-500">Times displayed in {timeZone}</p>
              </div>
              <Link
                href={role === "teacher" ? "/teacher/availability" : "/student/find-teachers"}
                className="rounded-xl bg-blue-700 px-3 py-1.5 text-xs font-bold text-white"
              >
                {role === "teacher" ? "Edit Hours" : "+ Book"}
              </Link>
            </div>

            {role === "teacher" && dayAvailability.length > 0 && (
              <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-950">
                <div className="font-bold text-slate-700 dark:text-slate-300">Teaching Windows (UTC)</div>
                {dayAvailability.map((a) => (
                  <div key={a.id} className="flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3 text-blue-600" />
                      {a.start_time.slice(0, 5)} – {a.end_time.slice(0, 5)} UTC
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        a.is_blocked ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {a.is_blocked ? "Blocked" : "Open"}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {selectedDayBookings.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No sessions scheduled on this date.</p>
            ) : (
              <div className="space-y-3">
                {selectedDayBookings.map((b) => {
                  const classId = classByBookingId[b.id];
                  const counterparty =
                    role === "teacher"
                      ? b.student?.full_name || "Student"
                      : b.teacher?.full_name || "Educator";
                  return (
                    <div
                      key={b.id}
                      className="space-y-2 rounded-2xl border border-slate-100 bg-[#F0F7FF] p-3.5 dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold">{b.subjects?.name || "Session"}</span>
                        <StatusBadge status={b.status} />
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        {role === "teacher" ? "Student" : "Teacher"}: <strong>{counterparty}</strong>
                        {b.booking_ref ? ` • Ref ${b.booking_ref}` : ""}
                      </div>
                      <div className="text-xs font-medium text-blue-700 dark:text-cyan-400">
                        {formatTimeInZone(b.start_at, timeZone)} – {formatTimeInZone(b.end_at, timeZone)} ({b.duration_minutes}m)
                      </div>
                      <div className="text-[11px] text-slate-400">
                        UTC: {formatDateTimeInZone(b.start_at, "UTC")} UTC
                      </div>
                      <div className="flex gap-2 pt-1">
                        {classId && b.status === "confirmed" && (
                          <Link
                            href={`${baseActionPath}/classes/${classId}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white"
                          >
                            <Video className="h-3 w-3" /> Classroom
                          </Link>
                        )}
                        <Link
                          href={role === "teacher" ? "/teacher/requests" : "/student/bookings"}
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold dark:border-slate-700"
                        >
                          Manage
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={CalendarIcon}
          title="Your calendar is open"
          description="Booked and confirmed sessions appear here in your local timezone."
        />
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => {
            const classId = classByBookingId[b.id];
            const counterparty =
              role === "teacher" ? b.student?.full_name || "Student" : b.teacher?.full_name || "Educator";
            return (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold">{b.subjects?.name || "Tutoring Session"}</span>
                    <StatusBadge status={b.status} />
                    {b.booking_ref && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold dark:bg-slate-800">
                        {b.booking_ref}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {formatDateTimeInZone(b.start_at, timeZone)} – {formatTimeInZone(b.end_at, timeZone)} ({timeZone}) •{" "}
                    <strong>{counterparty}</strong> • {b.duration_minutes} mins
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {classId && b.status === "confirmed" && (
                    <Link
                      href={`${baseActionPath}/classes/${classId}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white"
                    >
                      <Video className="h-3.5 w-3.5" /> Join Live Class
                    </Link>
                  )}
                  <Link
                    href={role === "teacher" ? "/teacher/requests" : "/student/bookings"}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold dark:border-slate-700"
                  >
                    Manage
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
