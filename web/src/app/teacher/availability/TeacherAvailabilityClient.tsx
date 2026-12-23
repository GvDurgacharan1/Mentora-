"use client";

import React, { useState } from "react";
import { Ban, Clock, Plus, Trash2 } from "lucide-react";
import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { AvailabilitySlot } from "@/types/database";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function TeacherAvailabilityClient({
  teacherId,
  initialSlots,
}: {
  teacherId: string;
  initialSlots: AvailabilitySlot[];
}) {
  const [slots, setSlots] = useState<AvailabilitySlot[]>(initialSlots);
  const [mode, setMode] = useState<"weekly" | "specific" | "blocked">("weekly");
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [specificDate, setSpecificDate] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("17:00");
  const [slotDuration, setSlotDuration] = useState(60);
  const [groupSession, setGroupSession] = useState(false);
  const [groupCapacity, setGroupCapacity] = useState(10);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (endTime <= startTime) {
      setError("End time must be strictly after start time.");
      return;
    }
    if ((mode === "specific" || mode === "blocked") && !specificDate) {
      setError("Select a specific calendar date.");
      return;
    }

    const db = getFirebaseDb();
    if (!db) return;

    setLoading(true);
    const isRecurring = mode === "weekly";
    const isBlocked = mode === "blocked";

    try {
      const slotId = `av_${teacherId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const slotDoc: AvailabilitySlot = {
        id: slotId,
        teacher_id: teacherId,
        is_recurring: isRecurring,
        is_blocked: isBlocked,
        day_of_week: isRecurring ? dayOfWeek : null,
        specific_date: isRecurring ? null : specificDate,
        start_time: `${startTime}:00`,
        end_time: `${endTime}:00`,
        timezone: "UTC",
        slot_duration_minutes: slotDuration,
        is_group_session: !isBlocked && groupSession,
        group_capacity: !isBlocked && groupSession ? groupCapacity : undefined,
      };
      await setDoc(doc(db, COLLECTIONS.AVAILABILITY, slotId), slotDoc);
      setSlots((prev) => [...prev, slotDoc]);
      setSpecificDate("");
    } catch (insertErr) {
      setError(insertErr instanceof Error ? insertErr.message : "Could not save availability slot");
    } finally {
      setLoading(false);
    }
  };

  const removeSlot = async (id: string) => {
    const db = getFirebaseDb();
    if (!db) return;
    await deleteDoc(doc(db, COLLECTIONS.AVAILABILITY, id));
    setSlots((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form
        onSubmit={addSlot}
        className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 text-blue-600" />
          <h2 className="text-lg font-bold">Manage Availability &amp; Blocked Exceptions</h2>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setMode("weekly")}
            className={`rounded-xl border py-2 text-xs font-bold ${
              mode === "weekly" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 dark:border-slate-700"
            }`}
          >
            Weekly Open
          </button>
          <button
            type="button"
            onClick={() => setMode("specific")}
            className={`rounded-xl border py-2 text-xs font-bold ${
              mode === "specific" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 dark:border-slate-700"
            }`}
          >
            Specific Date
          </button>
          <button
            type="button"
            onClick={() => setMode("blocked")}
            className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold ${
              mode === "blocked" ? "border-red-600 bg-red-50 text-red-700" : "border-slate-200 dark:border-slate-700"
            }`}
          >
            <Ban className="h-3.5 w-3.5" /> Block Date
          </button>
        </div>

        {mode === "weekly" ? (
          <select
            value={dayOfWeek}
            onChange={(e) => setDayOfWeek(Number(e.target.value))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            {WEEKDAYS.map((d, idx) => (
              <option key={d} value={idx}>
                {d}
              </option>
            ))}
          </select>
        ) : (
          <input
            type="date"
            required
            min={new Date().toISOString().slice(0, 10)}
            value={specificDate}
            onChange={(e) => setSpecificDate(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        )}

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold">Start (UTC)</label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">End (UTC)</label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Slot Size</label>
            <select
              value={slotDuration}
              onChange={(e) => setSlotDuration(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value={30}>30 min</option>
              <option value={45}>45 min</option>
              <option value={60}>60 min</option>
              <option value={90}>90 min</option>
              <option value={120}>120 min</option>
            </select>
          </div>
        </div>

        {mode !== "blocked" && (
          <div className="space-y-2 rounded-xl border border-blue-100 bg-blue-50/60 p-3 dark:border-slate-800 dark:bg-slate-950">
            <label className="flex items-start gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={groupSession}
                onChange={(event) => setGroupSession(event.target.checked)}
                className="mt-0.5"
              />
              Allow students booking the same course and exact time to join one group class.
            </label>
            {groupSession && (
              <p className="pl-6 text-[11px] text-slate-600 dark:text-slate-400">
                You enter the room first; students can join after you start the class. Students are focused on your video while you can view the group.
              </p>
            )}
            {groupSession && (
              <label className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                Maximum students in each class
                <select
                  value={groupCapacity}
                  onChange={(event) => setGroupCapacity(Number(event.target.value))}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900"
                >
                  {[2, 3, 4, 5, 8, 10, 15, 20, 30].map((capacity) => (
                    <option key={capacity} value={capacity}>{capacity} students</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-sm font-bold text-white ${
            mode === "blocked" ? "bg-red-600 hover:bg-red-700" : "bg-blue-700 hover:bg-blue-800"
          }`}
        >
          {mode === "blocked" ? <Ban className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {mode === "blocked" ? "Save Blocked Window" : "Save Availability"}
        </button>
      </form>

      <div className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold">Configured Windows &amp; Exceptions ({slots.length})</h2>
        {slots.length === 0 ? (
          <p className="text-sm text-slate-500">No availability windows added yet.</p>
        ) : (
          slots.map((s) => (
            <div
              key={s.id}
              className={`flex items-center justify-between rounded-xl border p-3.5 ${
                s.is_blocked
                  ? "border-red-200 bg-red-50/40 dark:border-red-900/50 dark:bg-red-950/20"
                  : "border-slate-100 dark:border-slate-800"
              }`}
            >
              <div>
                <div className="flex items-center gap-2 text-sm font-bold">
                  <span>
                    {s.is_recurring && s.day_of_week !== null ? WEEKDAYS[s.day_of_week] : s.specific_date}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      s.is_blocked ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"
                    }`}
                  >
                    {s.is_blocked ? "Blocked" : "Bookable"}
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  {s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)} UTC • {s.slot_duration_minutes}m slots
                  {s.is_group_session ? ` • Group class (up to ${s.group_capacity ?? 10})` : ""}
                </div>
              </div>
              <button
                type="button"
                onClick={() => removeSlot(s.id)}
                aria-label="Delete availability window"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
