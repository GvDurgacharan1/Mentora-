import { describe, expect, it } from "vitest";
import { calculateBookingPricing, generateSlotsForDate, intervalsOverlap } from "@/lib/booking/slots";
import type { AvailabilitySlot } from "@/types/database";

describe("Booking pricing & double-booking slot logic", () => {
  it("calculates total, platform commission, and teacher net amount accurately", () => {
    const res = calculateBookingPricing(60, 90, 15);
    expect(res.totalAmount).toBe(90);
    expect(res.platformFee).toBe(13.5);
    expect(res.teacherNetAmount).toBe(76.5);
  });

  it("detects overlapping intervals strictly using half-open ranges [start, end)", () => {
    const aStart = Date.parse("2026-12-20T10:00:00Z");
    const aEnd = Date.parse("2026-12-20T11:00:00Z");

    // Adjacent slot 11:00-12:00 must NOT overlap
    expect(intervalsOverlap(aStart, aEnd, Date.parse("2026-12-20T11:00:00Z"), Date.parse("2026-12-20T12:00:00Z"))).toBe(false);
    // Overlapping slot 10:30-11:30 MUST overlap
    expect(intervalsOverlap(aStart, aEnd, Date.parse("2026-12-20T10:30:00Z"), Date.parse("2026-12-20T11:30:00Z"))).toBe(true);
  });

  it("marks slots conflicting with active bookings unavailable while keeping cancelled slots open", () => {
    const availability: AvailabilitySlot[] = [
      {
        id: "slot-1",
        teacher_id: "teacher-1",
        day_of_week: 0, // Sunday 2026-12-20
        specific_date: null,
        start_time: "09:00:00",
        end_time: "12:00:00",
        timezone: "UTC",
        is_recurring: true,
        is_blocked: false,
        slot_duration_minutes: 60,
      },
    ];

    const bookings = [
      {
        start_at: "2026-12-20T10:00:00.000Z",
        end_at: "2026-12-20T11:00:00.000Z",
        status: "confirmed" as const,
      },
      {
        start_at: "2026-12-20T11:00:00.000Z",
        end_at: "2026-12-20T12:00:00.000Z",
        status: "cancelled" as const,
      },
    ];

    const nowMs = Date.parse("2026-12-19T00:00:00.000Z");
    const slots = generateSlotsForDate("2026-12-20", availability, bookings, 60, nowMs);

    expect(slots).toHaveLength(3);
    expect(slots[0].isAvailable).toBe(true);
    expect(slots[1].isAvailable).toBe(false);
    expect(slots[1].conflictReason).toBe("Already booked");
    expect(slots[2].isAvailable).toBe(true);
  });
});
