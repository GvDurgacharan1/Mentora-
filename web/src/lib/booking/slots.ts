import type { AvailabilitySlot, Booking } from "@/types/database";

export interface BookableSlot {
  startIso: string;
  endIso: string;
  label: string;
  localLabel: string;
  durationMinutes: number;
  isAvailable: boolean;
  conflictReason?: string;
  groupSeatsAvailable?: number;
}

export type BusySlot = Pick<Booking, "start_at" | "end_at" | "status"> &
  Partial<Pick<Booking, "id" | "subject_id" | "group_session_id" | "group_capacity">>;

export interface CancellationPolicyResult {
  policyKey:
    | "free_24h_full_refund"
    | "educator_cancelled_full_refund"
    | "late_within_24h_50pct"
    | "last_minute_nonrefundable";
  refundPercent: number;
  refundAmount: number;
  summary: string;
}

/**
 * Computes transparent booking totals and platform commission split.
 */
export function calculateBookingPricing(
  hourlyRate: number,
  durationMinutes: number,
  commissionPercent: number
) {
  const safeRate = Math.max(1, Number(hourlyRate) || 0);
  const safeDuration = Math.min(360, Math.max(15, Math.round(durationMinutes)));
  const safeCommission = Math.min(80, Math.max(0, Number(commissionPercent) || 0));

  const totalAmount = Number((safeRate * (safeDuration / 60)).toFixed(2));
  const platformFee = Number((totalAmount * (safeCommission / 100)).toFixed(2));
  const teacherNetAmount = Number(Math.max(0, totalAmount - platformFee).toFixed(2));

  return {
    hourlyRate: safeRate,
    durationMinutes: safeDuration,
    totalAmount,
    platformFee,
    teacherNetAmount,
  };
}

/**
 * Computes refund eligibility based on MENTORA's tiered cancellation policy.
 */
export function calculateCancellationPolicy(
  startAtIso: string,
  paidAmount: number,
  actorRole: "student" | "teacher" | "admin",
  nowMs: number = Date.now()
): CancellationPolicyResult {
  const safePaid = Math.max(0, Number(paidAmount) || 0);
  const hoursBefore = (Date.parse(startAtIso) - nowMs) / 3_600_000;

  if (actorRole === "teacher" || actorRole === "admin") {
    return {
      policyKey: "educator_cancelled_full_refund",
      refundPercent: 100,
      refundAmount: safePaid,
      summary: "Educator/Admin cancellation entitles the student to a 100% refund.",
    };
  }

  if (hoursBefore >= 24) {
    return {
      policyKey: "free_24h_full_refund",
      refundPercent: 100,
      refundAmount: safePaid,
      summary: "Free cancellation (24+ hours before start): 100% refund queued.",
    };
  }

  if (hoursBefore >= 2) {
    const partial = Number((safePaid * 0.5).toFixed(2));
    return {
      policyKey: "late_within_24h_50pct",
      refundPercent: 50,
      refundAmount: partial,
      summary: "Late cancellation (2–24 hours before start): 50% refund (₹" + partial.toFixed(2) + ") queued.",
    };
  }

  return {
    policyKey: "last_minute_nonrefundable",
    refundPercent: 0,
    refundAmount: 0,
    summary: "Last-minute cancellation (<2 hours before start): non-refundable.",
  };
}

/**
 * Formats an ISO UTC timestamp cleanly in the given IANA timezone.
 */
export function formatDateTimeInZone(iso: string, timeZone?: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: timeZone || undefined,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(dt);
  } catch {
    return dt.toLocaleString();
  }
}

export function formatTimeInZone(iso: string, timeZone?: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: timeZone || undefined,
      hour: "2-digit",
      minute: "2-digit",
    }).format(dt);
  } catch {
    return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
}

/**
 * Checks if two UTC intervals [aStart, aEnd) and [bStart, bEnd) overlap.
 */
export function intervalsOverlap(aStartMs: number, aEndMs: number, bStartMs: number, bEndMs: number): boolean {
  return aStartMs < bEndMs && bStartMs < aEndMs;
}

const ACTIVE_BOOKING_STATUSES = new Set(["pending", "confirmed", "rescheduled"]);

/**
 * Generates concrete UTC slots for a given YYYY-MM-DD date from teacher availability rules,
 * marking any slots overlapping active bookings or blocked exceptions as unavailable.
 */
export function generateSlotsForDate(
  dateStr: string,
  availability: AvailabilitySlot[],
  existingBookings: BusySlot[],
  durationOverride?: number,
  nowMs: number = Date.now(),
  displayTimeZone?: string,
  subjectId?: string
): BookableSlot[] {
  const targetDate = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(targetDate.getTime())) return [];

  const dayOfWeek = targetDate.getUTCDay();
  const matchingRules = availability.filter((slot) => {
    if (slot.is_blocked) return false;
    if (!slot.is_recurring && slot.specific_date === dateStr) return true;
    if (slot.is_recurring && slot.day_of_week === dayOfWeek) return true;
    return false;
  });

  const blockedRules = availability.filter(
    (slot) =>
      slot.is_blocked &&
      ((slot.specific_date && slot.specific_date === dateStr) ||
        (slot.is_recurring && slot.day_of_week === dayOfWeek))
  );

  const activeBookings = existingBookings.filter((b) => ACTIVE_BOOKING_STATUSES.has(b.status));
  const seenStarts = new Set<string>();
  const results: BookableSlot[] = [];

  for (const rule of matchingRules) {
    const durationMinutes = durationOverride || rule.slot_duration_minutes || 60;
    const incrementMinutes = Math.min(30, durationMinutes);
    const stepMinutes = durationOverride && durationOverride < rule.slot_duration_minutes ? incrementMinutes : rule.slot_duration_minutes || 60;
    const [sh, sm] = rule.start_time.split(":").map(Number);
    const [eh, em] = rule.end_time.split(":").map(Number);

    let cursorMinutes = sh * 60 + sm;
    const endMinutes = eh * 60 + em;

    while (cursorMinutes + durationMinutes <= endMinutes) {
      const startHour = Math.floor(cursorMinutes / 60);
      const startMin = cursorMinutes % 60;
      const startDate = new Date(
        `${dateStr}T${String(startHour).padStart(2, "0")}:${String(startMin).padStart(2, "0")}:00.000Z`
      );
      const startMs = startDate.getTime();
      const endMs = startMs + durationMinutes * 60_000;
      const startIso = startDate.toISOString();

      if (!seenStarts.has(startIso)) {
        seenStarts.add(startIso);
        let conflictReason: string | undefined;
        const endIso = new Date(endMs).toISOString();
        const overlaps = activeBookings.filter((b) =>
          intervalsOverlap(startMs, endMs, new Date(b.start_at).getTime(), new Date(b.end_at).getTime())
        );

        if (startMs <= nowMs + 5 * 60_000) {
          conflictReason = "Past time";
        } else if (
          blockedRules.some((blk) => {
            const [bsh, bsm] = blk.start_time.split(":").map(Number);
            const [beh, bem] = blk.end_time.split(":").map(Number);
            const blkStart = new Date(
              `${dateStr}T${String(bsh).padStart(2, "0")}:${String(bsm).padStart(2, "0")}:00.000Z`
            ).getTime();
            const blkEnd = new Date(
              `${dateStr}T${String(beh).padStart(2, "0")}:${String(bem).padStart(2, "0")}:00.000Z`
            ).getTime();
            return intervalsOverlap(startMs, endMs, blkStart, blkEnd);
          })
        ) {
          conflictReason = "Blocked by teacher";
        } else {
          if (overlaps.length > 0) {
            const groupId = overlaps[0].group_session_id;
            const sameGroupSlot = Boolean(groupId) && overlaps.every((booking) =>
              booking.group_session_id === groupId &&
              Boolean(booking.group_capacity) &&
              booking.start_at === startIso &&
              booking.end_at === endIso &&
              (!subjectId || booking.subject_id === subjectId)
            );
            const groupMembers = sameGroupSlot
              ? new Set(overlaps.map((booking) => booking.id || `${booking.start_at}_${booking.subject_id}`)).size
              : 0;
            const capacity = sameGroupSlot
              ? Math.min(...overlaps.map((booking) => Number(booking.group_capacity)))
              : 0;
            if (!sameGroupSlot || groupMembers >= capacity) {
              conflictReason = sameGroupSlot ? "Group class is full" : "Already booked";
            }
          }
        }

        const utcLabel = `${String(startHour).padStart(2, "0")}:${String(startMin).padStart(2, "0")} UTC`;
        const localStr = displayTimeZone ? formatTimeInZone(startIso, displayTimeZone) : utcLabel;

        const occupiedGroupSeats = getGroupSeatsAvailable(
          activeBookings,
          startIso,
          endIso,
          subjectId
        );
        const openGroupSeats = !conflictReason && rule.is_group_session
          ? Math.max(0, Math.min(30, Math.max(2, Number(rule.group_capacity) || 10)) - overlaps.length)
          : undefined;
        results.push({
          startIso,
          endIso,
          label: utcLabel,
          localLabel: displayTimeZone ? `${localStr} (${utcLabel})` : utcLabel,
          durationMinutes,
          isAvailable: !conflictReason,
          conflictReason,
          groupSeatsAvailable: occupiedGroupSeats ?? openGroupSeats,
        });
      }

      cursorMinutes += stepMinutes;
    }
  }

  return results.sort((a, b) => a.startIso.localeCompare(b.startIso));
}

function getGroupSeatsAvailable(
  bookings: BusySlot[],
  startAt: string,
  endAt: string,
  subjectId?: string
): number | undefined {
  const exact = bookings.filter((booking) =>
    ACTIVE_BOOKING_STATUSES.has(booking.status) &&
    booking.start_at === startAt &&
    booking.end_at === endAt &&
    Boolean(booking.group_session_id) &&
    Boolean(booking.group_capacity) &&
    (!subjectId || booking.subject_id === subjectId)
  );
  if (exact.length === 0) return undefined;
  const groupId = exact[0].group_session_id;
  if (exact.some((booking) => booking.group_session_id !== groupId)) return undefined;
  const bookedCount = new Set(exact.map((booking) => booking.id || `${booking.start_at}_${booking.subject_id}`)).size;
  return Math.max(0, Math.min(...exact.map((booking) => Number(booking.group_capacity))) - bookedCount);
}

/**
 * Checks whether a teacher has at least one open bookable slot on the requested YYYY-MM-DD date.
 */
export function hasAvailableSlotOnDate(
  dateStr: string,
  availability: AvailabilitySlot[],
  existingBookings: BusySlot[],
  durationMinutes = 60,
  nowMs: number = Date.now()
): boolean {
  const slots = generateSlotsForDate(dateStr, availability, existingBookings, durationMinutes, nowMs);
  return slots.some((s) => s.isAvailable);
}

/**
 * Finds the nearest upcoming date (YYYY-MM-DD) within `daysAhead` days that has at least one open slot.
 */
export function findNextAvailableDate(
  availability: AvailabilitySlot[],
  existingBookings: BusySlot[],
  fromDateStr: string = new Date().toISOString().slice(0, 10),
  daysAhead = 14,
  durationMinutes = 60,
  nowMs: number = Date.now()
): string | null {
  const base = new Date(`${fromDateStr}T00:00:00.000Z`);
  if (Number.isNaN(base.getTime())) return null;

  for (let i = 0; i <= daysAhead; i++) {
    const candidate = new Date(base.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    if (hasAvailableSlotOnDate(candidate, availability, existingBookings, durationMinutes, nowMs)) {
      return candidate;
    }
  }
  return null;
}
