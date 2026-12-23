import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { invalidatePublicDiscoveryCatalog } from "@/lib/booking/catalogServer";
import {
  cancelBookingAtomic,
  DomainTransactionError,
  markBookingNoShowAtomic,
  rescheduleBookingAtomic,
  respondBookingAtomic,
} from "@/lib/firebase/transactions";
import type { BookingEvent } from "@/types/database";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getVerifiedServerSession(request);
  if (!session.uid || !session.profile) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  try {
    const booking = await db.collection(COLLECTIONS.BOOKINGS).doc(id).get();
    if (!booking.exists) return NextResponse.json({ error: "Booking not found" }, { status: 404 });

    const bookingData = booking.data();
    const isParticipant = bookingData?.student_id === session.uid || bookingData?.teacher_id === session.uid;
    if (!isParticipant && session.profile.role !== "admin") {
      return NextResponse.json({ error: "You cannot view this booking history" }, { status: 403 });
    }

    const eventSnapshot = await db.collection(COLLECTIONS.BOOKING_EVENTS)
      .where("booking_id", "==", id)
      .get();
    const bookingEvents = eventSnapshot.docs
      .map((doc) => ({ id: doc.id, ...doc.data() }) as BookingEvent)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    return NextResponse.json({ bookingEvents }, {
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  } catch (error) {
    console.error("[bookings/history] load failed:", error);
    return NextResponse.json({ error: "Could not load booking history" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid || !session.profile) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  try {
    const { action, reason, note, newStartAt, newEndAt } = await request.json();

    if (action === "confirm" || action === "reject") {
      const booking = await respondBookingAtomic(db, {
        bookingId: id,
        teacherId: session.uid,
        action,
        note: String(note || reason || ""),
      });
      invalidatePublicDiscoveryCatalog(db);
      return NextResponse.json({ booking });
    }

    if (action === "cancel") {
      const booking = await cancelBookingAtomic(db, {
        bookingId: id,
        actorId: session.uid,
        actorRole: session.profile.role,
        reason: String(reason || "Cancelled by user"),
      });
      invalidatePublicDiscoveryCatalog(db);
      return NextResponse.json({ booking });
    }

    if (action === "reschedule") {
      if (!newStartAt || !newEndAt) {
        return NextResponse.json({ error: "newStartAt and newEndAt are required" }, { status: 400 });
      }
      const booking = await rescheduleBookingAtomic(db, {
        bookingId: id,
        actorId: session.uid,
        actorRole: session.profile.role,
        newStartAt: String(newStartAt),
        newEndAt: String(newEndAt),
        note: String(note || reason || ""),
      });
      invalidatePublicDiscoveryCatalog(db);
      return NextResponse.json({ booking });
    }

    if (action === "no_show") {
      const booking = await markBookingNoShowAtomic(db, {
        bookingId: id,
        teacherId: session.uid,
        note: String(note || reason || "Marked as no-show by teacher"),
      });
      invalidatePublicDiscoveryCatalog(db);
      return NextResponse.json({ booking });
    }

    return NextResponse.json({ error: "Unsupported booking action" }, { status: 400 });
  } catch (err) {
    if (err instanceof DomainTransactionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid request" },
      { status: 400 }
    );
  }
}
