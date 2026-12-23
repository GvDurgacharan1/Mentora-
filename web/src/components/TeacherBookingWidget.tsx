"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Clock,
  CreditCard,
  Heart,
  Info,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  calculateBookingPricing,
  findNextAvailableDate,
  formatDateTimeInZone,
  generateSlotsForDate,
  hasAvailableSlotOnDate,
  type BusySlot,
} from "@/lib/booking/slots";
import type { AvailabilitySlot, Subject, TeacherSubject } from "@/types/database";

const FLEX_HOURS_UTC = ["09:00", "11:00", "14:00", "16:00", "18:00"];

export function TeacherBookingWidget({
  teacherId,
  teacherName,
  teacherAvatarUrl = null,
  teachingMode = "online",
  defaultRate,
  commissionRate,
  teacherSubjects,
  allSubjects,
  availability,
  existingBookings,
  viewerId,
  viewerRole,
  viewerTimezone = null,
  initialFavorited,
}: {
  teacherId: string;
  teacherName: string;
  teacherAvatarUrl?: string | null;
  teachingMode?: string;
  defaultRate: number;
  commissionRate: number;
  teacherSubjects: (TeacherSubject & { subjects?: Subject })[];
  allSubjects: Subject[];
  availability: AvailabilitySlot[];
  existingBookings: BusySlot[];
  viewerId: string | null;
  viewerRole: string | null;
  viewerTimezone?: string | null;
  initialFavorited: boolean;
}) {
  const router = useRouter();
  const displayZone = useMemo(() => {
    if (viewerTimezone && viewerTimezone !== "UTC") return viewerTimezone;
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  }, [viewerTimezone]);

  const hasPublishedSchedule = useMemo(
    () => availability.some((a) => !a.is_blocked),
    [availability]
  );

  const initialDate = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const tomorrowStr = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    if (hasPublishedSchedule) {
      return (
        findNextAvailableDate(availability, existingBookings, todayStr, 14, 60) || tomorrowStr
      );
    }
    return tomorrowStr;
  }, [availability, existingBookings, hasPublishedSchedule]);

  const upcoming7Days = useMemo(() => {
    const todayMs = Date.now();
    return Array.from({ length: 7 }, (_, i) => {
      const dateStr = new Date(todayMs + i * 86_400_000).toISOString().slice(0, 10);
      const isOpen = hasPublishedSchedule
        ? hasAvailableSlotOnDate(dateStr, availability, existingBookings, 60)
        : true;
      const d = new Date(`${dateStr}T12:00:00.000Z`);
      return {
        dateStr,
        dayShort: d.toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" }),
        dayNum: dateStr.slice(8, 10),
        isOpen,
      };
    });
  }, [availability, existingBookings, hasPublishedSchedule]);

  const subjectChoices =
    teacherSubjects.length > 0
      ? teacherSubjects.map((ts) => ({
          id: ts.subject_id,
          name: ts.subjects?.name ?? "Subject",
          rate: Number(ts.hourly_rate),
        }))
      : allSubjects.map((s) => ({
          id: s.id,
          name: s.name,
          rate: Number(defaultRate),
        }));

  const [selectedSubjectId, setSelectedSubjectId] = useState(subjectChoices[0]?.id ?? "");
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [duration, setDuration] = useState<number>(60);
  const [selectedSlotIso, setSelectedSlotIso] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [favorited, setFavorited] = useState(initialFavorited);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedSubject = subjectChoices.find((s) => s.id === selectedSubjectId);
  const activeRate = selectedSubject?.rate ?? defaultRate;
  const pricing = calculateBookingPricing(activeRate, duration, commissionRate);

  const generatedSlots = useMemo(() => {
    if (hasPublishedSchedule) {
      return generateSlotsForDate(
        selectedDate,
        availability,
        existingBookings,
        duration,
        Date.now(),
        displayZone,
        selectedSubjectId
      );
    }
    // When a newly approved teacher hasn't added custom windows yet, synthesize open request slots while blocking conflicts
    const syntheticAvailability: AvailabilitySlot[] = FLEX_HOURS_UTC.map((hhmm, idx) => ({
      id: `flex-${idx}`,
      teacher_id: teacherId,
      day_of_week: new Date(`${selectedDate}T00:00:00.000Z`).getUTCDay(),
      specific_date: selectedDate,
      start_time: `${hhmm}:00`,
      end_time: `${String(Number(hhmm.slice(0, 2)) + 2).padStart(2, "0")}:00:00`,
      timezone: "UTC",
      is_recurring: false,
      is_blocked: false,
      slot_duration_minutes: duration,
    }));
    const blockedOnly = availability.filter((a) => a.is_blocked);
    return generateSlotsForDate(
      selectedDate,
      [...syntheticAvailability, ...blockedOnly],
      existingBookings,
      duration,
      Date.now(),
      displayZone,
      selectedSubjectId
    ).filter((slot, idx, arr) => arr.findIndex((x) => x.startIso === slot.startIso) === idx);
  }, [availability, displayZone, duration, existingBookings, hasPublishedSchedule, selectedDate, teacherId]);

  const firstOpenSlot = useMemo(() => generatedSlots.find((s) => s.isAvailable) ?? null, [generatedSlots]);
  const selectedSlotObj =
    generatedSlots.find((s) => s.startIso === selectedSlotIso && s.isAvailable) || firstOpenSlot;
  const effectiveStartIso = selectedSlotObj?.startIso ?? null;

  const nextAvailableSuggestion = useMemo(
    () =>
      !firstOpenSlot && hasPublishedSchedule
        ? findNextAvailableDate(availability, existingBookings, selectedDate, 14, duration)
        : null,
    [availability, duration, existingBookings, firstOpenSlot, hasPublishedSchedule, selectedDate]
  );

  const toggleFavorite = async () => {
    if (!viewerId || viewerRole !== "student") {
      router.push(`/login?next=/teachers/${teacherId}`);
      return;
    }
    const db = getFirebaseDb();
    if (!db) return;

    const favId = `${viewerId}_${teacherId}`;
    const favRef = doc(db, COLLECTIONS.FAVORITES, favId);
    if (favorited) {
      await deleteDoc(favRef);
      setFavorited(false);
    } else {
      await setDoc(favRef, {
        id: favId,
        student_id: viewerId,
        teacher_id: teacherId,
        created_at: new Date().toISOString(),
      });
      setFavorited(true);
    }
  };

  const handleBookAndCheckout = async (provider: "razorpay" | "stripe" | "sandbox") => {
    if (!viewerId) {
      router.push(`/login?next=/teachers/${teacherId}`);
      return;
    }
    if (viewerRole !== "student") {
      setError("Only Student accounts can book tutoring sessions.");
      return;
    }
    if (!selectedSubjectId) {
      setError("Please select a subject first.");
      return;
    }
    if (!effectiveStartIso) {
      setError("Please choose an available date and open time slot.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const bookingRes = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId,
          subjectId: selectedSubjectId,
          startAt: effectiveStartIso,
          durationMinutes: duration,
          studentNotes: notes,
          provider,
        }),
      });
      const bookingData = await bookingRes.json();
      if (!bookingRes.ok) {
        throw new Error(bookingData.error || "Booking failed");
      }

      const bookingId = bookingData.booking?.id;
      if (!bookingId) throw new Error("Missing booking confirmation ID");

      // Step 7: Route directly to dedicated Razorpay / Stripe / Server-Verified Checkout
      router.push(`/student/checkout/${bookingId}?provider=${provider}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reserve booking slot");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      {/* Step 1 Header: Selected Educator + Save Favorite */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-blue-800 to-purple-600 text-sm font-bold text-white">
            {teacherAvatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={teacherAvatarUrl} alt={teacherName} className="h-full w-full object-cover" />
            ) : (
              teacherName.charAt(0).toUpperCase()
            )}
          </div>
          <div>
            <div className="flex items-center gap-1 text-xs font-semibold text-emerald-600">
              <ShieldCheck className="h-3.5 w-3.5" /> Book with {teacherName}
            </div>
            <div className="text-xl font-extrabold text-slate-900 dark:text-white">
              ₹{activeRate.toFixed(2)} <span className="text-xs font-medium text-slate-500">/ hour</span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleFavorite}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
            favorited
              ? "border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
              : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          }`}
        >
          <Heart className={`h-4 w-4 ${favorited ? "fill-current" : ""}`} />
          {favorited ? "Saved" : "Save"}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Step 2: Choose Subject */}
      <div>
        <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
          Step 1 — Choose Subject
        </label>
        <select
          value={selectedSubjectId}
          onChange={(e) => {
            setSelectedSubjectId(e.target.value);
            setSelectedSlotIso("");
          }}
          className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
        >
          {subjectChoices.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} (₹{s.rate.toFixed(0)}/hr)
            </option>
          ))}
        </select>
      </div>

      {/* Step 3: Select Date */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
            <Calendar className="h-3.5 w-3.5 text-blue-600" /> Step 2 — Select Date
          </label>
          <span className="text-[11px] text-slate-500">Shown in {displayZone}</span>
        </div>

        <div className="mb-2 grid grid-cols-7 gap-1">
          {upcoming7Days.map((d) => {
            const active = selectedDate === d.dateStr;
            return (
              <button
                key={d.dateStr}
                type="button"
                onClick={() => {
                  setSelectedDate(d.dateStr);
                  setSelectedSlotIso("");
                }}
                className={`flex flex-col items-center rounded-xl border py-1.5 text-[11px] transition ${
                  active
                    ? "border-blue-600 bg-blue-700 text-white"
                    : "border-slate-200 hover:border-blue-300 dark:border-slate-700"
                }`}
              >
                <span className="opacity-80">{d.dayShort}</span>
                <span className="font-bold">{d.dayNum}</span>
                <span
                  className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                    d.isOpen ? "bg-emerald-400" : "bg-slate-300 dark:bg-slate-700"
                  }`}
                />
              </button>
            );
          })}
        </div>

        <input
          type="date"
          value={selectedDate}
          min={new Date().toISOString().slice(0, 10)}
          onChange={(e) => {
            setSelectedDate(e.target.value);
            setSelectedSlotIso("");
          }}
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
        />
      </div>

      {/* Step 5: Session Duration */}
      <div>
        <label className="mb-1.5 flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
          <Clock className="h-3.5 w-3.5 text-blue-600" /> Step 3 — Session Duration
        </label>
        <div className="grid grid-cols-5 gap-1.5">
          {[30, 45, 60, 90, 120].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setDuration(m);
                setSelectedSlotIso("");
              }}
              className={`rounded-lg py-2 text-xs font-semibold ${
                duration === m
                  ? "bg-blue-700 text-white"
                  : "border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300"
              }`}
            >
              {m}m
            </button>
          ))}
        </div>
      </div>

      {/* Step 4: Available Time Slots */}
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
            Step 4 — Available Time Slots
          </span>
          <span className="text-[11px] text-slate-500">UTC + Local Time</span>
        </div>

        {generatedSlots.length > 0 && firstOpenSlot ? (
          <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto pr-1">
            {generatedSlots.map((slot) => (
              <button
                key={slot.startIso}
                type="button"
                disabled={!slot.isAvailable}
                title={slot.conflictReason || slot.localLabel}
                onClick={() => setSelectedSlotIso(slot.startIso)}
                className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                  !slot.isAvailable
                    ? "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400 line-through dark:border-slate-800 dark:bg-slate-950"
                    : effectiveStartIso === slot.startIso
                    ? "border-blue-600 bg-blue-50 font-bold text-blue-800 dark:bg-blue-950 dark:text-cyan-300"
                    : "border-slate-200 font-semibold hover:border-blue-300 dark:border-slate-700"
                }`}
              >
                <div>{slot.localLabel.split(" (")[0]}</div>
                <div className="text-[10px] font-normal opacity-75">
                  {slot.isAvailable
                    ? slot.groupSeatsAvailable !== undefined
                      ? `${slot.label} • ${slot.groupSeatsAvailable} group seats left`
                      : slot.label
                    : slot.conflictReason}
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <div>No open {duration}-minute slots on {selectedDate}. Unavailable slots cannot be booked.</div>
            {nextAvailableSuggestion && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(nextAvailableSuggestion);
                  setSelectedSlotIso("");
                }}
                className="rounded-lg bg-blue-700 px-3 py-1.5 text-[11px] font-bold text-white"
              >
                Jump to Next Open Date ({nextAvailableSuggestion})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Topic Notes */}
      <div>
        <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
          Topic / Learning Goals (Optional)
        </label>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="What would you like to cover in this session?"
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
        />
      </div>

      {/* Step 6: Booking Summary */}
      <div className="space-y-2 rounded-2xl bg-[#F0F7FF] p-4 text-xs dark:bg-slate-950">
        <div className="font-bold text-slate-900 dark:text-white">Booking Summary</div>
        <div className="flex justify-between text-slate-600 dark:text-slate-400">
          <span>Subject &amp; Mode</span>
          <span className="font-semibold text-slate-900 dark:text-white">
            {selectedSubject?.name} ({teachingMode.replace("_", " ")})
          </span>
        </div>
        <div className="flex justify-between text-slate-600 dark:text-slate-400">
          <span>Selected Time</span>
          <span className="font-semibold text-slate-900 dark:text-white">
            {effectiveStartIso ? formatDateTimeInZone(effectiveStartIso, displayZone) : "Choose slot"}
          </span>
        </div>
        <div className="flex justify-between text-slate-600 dark:text-slate-400">
          <span>Duration &amp; Fee</span>
          <span>
            {duration} mins (₹{pricing.platformFee.toFixed(2)} platform fee)
          </span>
        </div>
        <div className="flex justify-between border-t border-blue-100 pt-2 text-sm font-extrabold text-slate-900 dark:border-slate-800 dark:text-white">
          <span>Total Due</span>
          <span className="text-blue-700 dark:text-cyan-400">₹{pricing.totalAmount.toFixed(2)}</span>
        </div>
        <div className="flex items-start gap-1.5 pt-1 text-[11px] text-slate-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
          <span>
            <Link href="/cancellation-policy" className="font-semibold text-blue-700 underline dark:text-cyan-400">
              Cancellation policy
            </Link>
            : 100% refund &ge;24h before start, 50% refund 2–24h, non-refundable &lt;2h.
          </span>
        </div>
      </div>

      {/* Step 7: Confirm Booking & Continue to Secure Checkout */}
      <button
        type="button"
        disabled={loading || !effectiveStartIso}
        onClick={() => handleBookAndCheckout("razorpay")}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 py-3 text-sm font-bold text-white shadow-md transition hover:opacity-95 disabled:opacity-50"
      >
        <CreditCard className="h-4 w-4" />
        {loading ? "Securing Slot..." : `Continue to Checkout (₹${pricing.totalAmount.toFixed(2)})`}
      </button>

      <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
        <Lock className="h-3 w-3" />
        <span>Razorpay INR / Stripe supported • Server-verified checkout</span>
        <Sparkles className="h-3 w-3 text-cyan-500" />
      </div>
    </div>
  );
}
