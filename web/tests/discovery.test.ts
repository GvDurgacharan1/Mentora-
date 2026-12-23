import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAdminDb, mockSession, mockTx } = vi.hoisted(() => ({
  mockAdminDb: { current: {} as unknown },
  mockSession: {
    current: {
      configured: true,
      uid: "tch-1" as string | null,
      email: "tch@mentora.edu" as string | null,
      emailVerified: true,
      profile: { id: "tch-1", role: "teacher", status: "active" } as Record<string, unknown> | null,
    },
  },
  mockTx: {
    rescheduleBookingAtomic: vi.fn(),
    markBookingNoShowAtomic: vi.fn(),
    respondBookingAtomic: vi.fn(),
    cancelBookingAtomic: vi.fn(),
  },
}));

vi.mock("@/lib/firebase/admin", () => ({
  getAdminDb: vi.fn(() => mockAdminDb.current),
}));

vi.mock("@/lib/firebase/session", () => ({
  getVerifiedServerSession: vi.fn(async () => mockSession.current),
}));

vi.mock("@/lib/firebase/transactions", async () => {
  const actual = await vi.importActual<typeof import("@/lib/firebase/transactions")>("@/lib/firebase/transactions");
  return {
    ...actual,
    rescheduleBookingAtomic: mockTx.rescheduleBookingAtomic,
    markBookingNoShowAtomic: mockTx.markBookingNoShowAtomic,
    respondBookingAtomic: mockTx.respondBookingAtomic,
    cancelBookingAtomic: mockTx.cancelBookingAtomic,
  };
});

import {
  filterAndSortTeachers,
  getTeacherAvailabilityLabel,
  type TeacherCatalogItem,
} from "@/lib/booking/discovery";
import {
  calculateCancellationPolicy,
  findNextAvailableDate,
  formatDateTimeInZone,
  generateSlotsForDate,
  hasAvailableSlotOnDate,
} from "@/lib/booking/slots";
import { DomainTransactionError } from "@/lib/firebase/transactions";
import { PATCH as bookingActionPatch } from "@/app/api/bookings/[id]/route";

function makeTeacher(overrides: Partial<TeacherCatalogItem> = {}): TeacherCatalogItem {
  return {
    id: "t-1",
    headline: "Applied Mathematics Educator",
    bio: "Helping students master linear algebra and probability.",
    primary_qualification: "Ph.D. Mathematics",
    teaching_methodology: "Socratic derivation and problem decomposition.",
    years_experience: 7,
    hourly_rate: 55,
    currency: "USD",
    teaching_mode: "online",
    verification_status: "approved",
    verification_notes: null,
    verified_by: null,
    verified_at: null,
    rating_avg: 4.9,
    review_count: 32,
    total_students: 20,
    total_sessions: 90,
    commission_rate: 15,
    payout_account_json: {},
    languages: ["English", "Spanish"],
    is_featured: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    profiles: {
      id: "t-1",
      email: "math@mentora.edu",
      full_name: "Dr. Elena Vance",
      avatar_url: null,
      phone: null,
      role: "teacher",
      status: "active",
      timezone: "UTC",
      preferred_theme: "system",
      bio: "",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
    teacher_subjects: [
      {
        id: "ts-1",
        teacher_id: "t-1",
        subject_id: "sub-math",
        hourly_rate: 55,
        proficiency_level: "all_levels",
        description: "",
        is_active: true,
        subjects: {
          id: "sub-math",
          name: "Calculus & Linear Algebra",
          slug: "calculus-linear-algebra",
          category: "Mathematics",
          description: "",
          icon_name: "calculator",
          is_active: true,
          display_order: 1,
        },
      },
    ],
    availability: [
      {
        id: "av-1",
        teacher_id: "t-1",
        day_of_week: 0,
        specific_date: null,
        start_time: "09:00:00",
        end_time: "11:00:00",
        timezone: "UTC",
        is_recurring: true,
        is_blocked: false,
        slot_duration_minutes: 60,
      },
    ],
    qualifications: [],
    ...overrides,
  };
}

describe("MENTORA Teacher Discovery, Filtering & Sorting", () => {
  const t1 = makeTeacher();
  const t2 = makeTeacher({
    id: "t-2",
    headline: "Systems & Algorithms Coach",
    bio: "Competitive programming and distributed systems.",
    primary_qualification: "Master of Computer Science",
    teaching_methodology: "Code walkthroughs and timed mock interviews.",
    years_experience: 4,
    hourly_rate: 35,
    teaching_mode: "in_person",
    rating_avg: 4.5,
    review_count: 14,
    languages: ["English", "Hindi"],
    is_featured: false,
    profiles: {
      ...t1.profiles!,
      id: "t-2",
      full_name: "Rohan Mehta",
    },
    teacher_subjects: [
      {
        id: "ts-2",
        teacher_id: "t-2",
        subject_id: "sub-cs",
        hourly_rate: 35,
        proficiency_level: "advanced",
        description: "",
        is_active: true,
        subjects: {
          id: "sub-cs",
          name: "Data Structures & Algorithms",
          slug: "data-structures-algorithms",
          category: "Computer Science",
          description: "",
          icon_name: "code",
          is_active: true,
          display_order: 2,
        },
      },
    ],
    availability: [
      {
        id: "av-2",
        teacher_id: "t-2",
        day_of_week: 0,
        specific_date: null,
        start_time: "10:00:00",
        end_time: "11:00:00",
        timezone: "UTC",
        is_recurring: true,
        is_blocked: false,
        slot_duration_minutes: 60,
      },
    ],
  });

  it("filters accurately by qualification, experience, min/max rate, language, mode, and date availability", () => {
    const busyMap = {
      "t-2": [
        {
          start_at: "2026-12-20T10:00:00.000Z",
          end_at: "2026-12-20T11:00:00.000Z",
          status: "confirmed" as const,
        },
      ],
    };
    const nowMs = Date.parse("2026-12-19T00:00:00.000Z");

    expect(filterAndSortTeachers([t1, t2], busyMap, { qualification: "phd" }).map((t) => t.id)).toEqual(["t-1"]);
    expect(filterAndSortTeachers([t1, t2], busyMap, { qualification: "masters" }).map((t) => t.id)).toEqual(["t-2"]);
    expect(filterAndSortTeachers([t1, t2], busyMap, { minExperience: 6 }).map((t) => t.id)).toEqual(["t-1"]);
    expect(filterAndSortTeachers([t1, t2], busyMap, { minRate: 30, maxRate: 40 }).map((t) => t.id)).toEqual(["t-2"]);
    expect(filterAndSortTeachers([t1, t2], busyMap, { language: "Hindi" }).map((t) => t.id)).toEqual(["t-2"]);
    expect(filterAndSortTeachers([t1, t2], busyMap, { teachingMode: "online" }).map((t) => t.id)).toEqual(["t-1"]);
    expect(filterAndSortTeachers([t1, t2], busyMap, { minRating: 4.8 }).map((t) => t.id)).toEqual(["t-1"]);

    const dateFiltered = filterAndSortTeachers([t1, t2], busyMap, {
      availableDate: "2026-12-20",
      nowMs,
    });
    expect(dateFiltered.map((t) => t.id)).toEqual(["t-1"]);
  });

  it("sorts cleanly by price ascending, price descending, experience, and rating", () => {
    expect(filterAndSortTeachers([t1, t2], {}, { sortBy: "price_asc" }).map((t) => t.id)).toEqual(["t-2", "t-1"]);
    expect(filterAndSortTeachers([t1, t2], {}, { sortBy: "price_desc" }).map((t) => t.id)).toEqual(["t-1", "t-2"]);
    expect(filterAndSortTeachers([t1, t2], {}, { sortBy: "experience" }).map((t) => t.id)).toEqual(["t-1", "t-2"]);
    expect(filterAndSortTeachers([t1, t2], {}, { sortBy: "rating" }).map((t) => t.id)).toEqual(["t-1", "t-2"]);
  });

  it("computes teacher availability status label and next open date", () => {
    const nowMs = Date.parse("2026-12-19T12:00:00.000Z");
    expect(hasAvailableSlotOnDate("2026-12-20", t1.availability!, [], 60, nowMs)).toBe(true);
    expect(findNextAvailableDate(t1.availability!, [], "2026-12-19", 7, 60, nowMs)).toBe("2026-12-20");

    const info = getTeacherAvailabilityLabel(t1, [], nowMs);
    expect(info.isAvailableSoon).toBe(true);
    expect(info.label).toBe("Next slot: 2026-12-20");
  });
});

describe("MENTORA Cancellation Policy, Timezones & Booking Action API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calculates tiered cancellation policy refund percentages cleanly", () => {
    const nowMs = Date.parse("2026-12-20T10:00:00.000Z");
    const over24h = calculateCancellationPolicy("2026-12-21T11:00:00.000Z", 100, "student", nowMs);
    expect(over24h.refundPercent).toBe(100);
    expect(over24h.refundAmount).toBe(100);

    const between2And24h = calculateCancellationPolicy("2026-12-20T16:00:00.000Z", 100, "student", nowMs);
    expect(between2And24h.refundPercent).toBe(50);
    expect(between2And24h.refundAmount).toBe(50);

    const under2h = calculateCancellationPolicy("2026-12-20T11:00:00.000Z", 100, "student", nowMs);
    expect(under2h.refundPercent).toBe(0);
    expect(under2h.refundAmount).toBe(0);

    const teacherCancelled = calculateCancellationPolicy("2026-12-20T11:00:00.000Z", 100, "teacher", nowMs);
    expect(teacherCancelled.refundPercent).toBe(100);
  });

  it("formats UTC slots with local timezone labels and blocks teacher exceptions", () => {
    const availability = [
      {
        id: "open-1",
        teacher_id: "t-1",
        day_of_week: 0,
        specific_date: null,
        start_time: "09:00:00",
        end_time: "12:00:00",
        timezone: "UTC",
        is_recurring: true,
        is_blocked: false,
        slot_duration_minutes: 60,
      },
      {
        id: "blk-1",
        teacher_id: "t-1",
        day_of_week: null,
        specific_date: "2026-12-20",
        start_time: "10:00:00",
        end_time: "11:00:00",
        timezone: "UTC",
        is_recurring: false,
        is_blocked: true,
        slot_duration_minutes: 60,
      },
    ];
    const slots = generateSlotsForDate(
      "2026-12-20",
      availability,
      [],
      60,
      Date.parse("2026-12-19T00:00:00.000Z"),
      "America/New_York"
    );
    expect(slots).toHaveLength(3);
    expect(slots[0].isAvailable).toBe(true);
    expect(slots[0].localLabel).toContain("09:00 UTC");
    expect(slots[1].isAvailable).toBe(false);
    expect(slots[1].conflictReason).toBe("Blocked by teacher");
    const formatted = formatDateTimeInZone("2026-12-20T15:00:00.000Z", "UTC");
    expect(formatted).toContain("Dec");
    expect(formatted).toContain("20");
  });

  it("PATCH /api/bookings/[id] routes reschedule, 409 conflicts, and no_show actions via Firebase transactions", async () => {
    mockTx.rescheduleBookingAtomic.mockRejectedValueOnce(new DomainTransactionError("Slot conflict", 409));
    mockTx.markBookingNoShowAtomic.mockResolvedValueOnce({ id: "bk-1", status: "no_show" });

    const conflictRes = await bookingActionPatch(
      new Request("http://localhost:3000/api/bookings/bk-1", {
        method: "PATCH",
        body: JSON.stringify({
          action: "reschedule",
          newStartAt: "2026-12-20T10:00:00Z",
          newEndAt: "2026-12-20T11:00:00Z",
        }),
      }),
      { params: Promise.resolve({ id: "bk-1" }) }
    );
    expect(conflictRes.status).toBe(409);

    const noShowRes = await bookingActionPatch(
      new Request("http://localhost:3000/api/bookings/bk-1", {
        method: "PATCH",
        body: JSON.stringify({ action: "no_show", note: "Student absent" }),
      }),
      { params: Promise.resolve({ id: "bk-1" }) }
    );
    expect(noShowRes.status).toBe(200);
    expect(mockTx.markBookingNoShowAtomic).toHaveBeenCalledWith(mockAdminDb.current, {
      bookingId: "bk-1",
      teacherId: "tch-1",
      note: "Student absent",
    });
  });
});
