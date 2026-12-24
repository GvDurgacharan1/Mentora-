import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { listCollection } from "@/lib/firebase/serverStore";
import type { AvailabilitySlot, Booking } from "@/types/database";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || id.length > 128 || id.includes("..") || !/^[a-zA-Z0-9._-]+$/.test(id)) {
    return NextResponse.json({ error: "Invalid teacher identifier" }, { status: 400 });
  }
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const [availability, bookings] = await Promise.all([
    listCollection<AvailabilitySlot>(db, COLLECTIONS.AVAILABILITY, {
      filters: [{ field: "teacher_id", op: "==", value: id }],
    }),
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [{ field: "teacher_id", op: "==", value: id }],
    }),
  ]);

  const busySlots = bookings
    .filter((b) => ["pending", "confirmed", "rescheduled"].includes(b.status))
    .map((b) => ({
      start_at: b.start_at,
      end_at: b.end_at,
      status: b.status,
      id: b.id,
      subject_id: b.subject_id,
      group_session_id: b.group_session_id,
      group_capacity: b.group_capacity,
    }));

  return NextResponse.json({ availability, busySlots });
}
