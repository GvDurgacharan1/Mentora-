import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { completeBookingPaymentAtomic, failBookingPaymentAtomic } from "@/lib/firebase/transactions";
import type { Booking } from "@/types/database";

export async function POST(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  if (!stripeSecret) {
    return NextResponse.json({ error: "Stripe secret key is not configured" }, { status: 503 });
  }

  try {
    const { bookingId, sessionId } = await request.json();
    if (!bookingId || !sessionId) {
      return NextResponse.json({ error: "bookingId and sessionId are required" }, { status: 400 });
    }

    const bookingSnap = await db.collection(COLLECTIONS.BOOKINGS).doc(String(bookingId)).get();
    const booking = bookingSnap.exists ? (bookingSnap.data() as Booking) : null;
    if (!booking || booking.student_id !== session.uid) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const stripeRes = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      headers: { Authorization: `Bearer ${stripeSecret}` },
    });
    const stripeSession = await stripeRes.json();

    if (!stripeRes.ok || stripeSession.payment_status !== "paid" || stripeSession.metadata?.booking_id !== bookingId) {
      await failBookingPaymentAtomic(db, {
        bookingId,
        reason: "Stripe session verification confirmed unpaid status",
        provider: "stripe",
        paymentMethod: "card",
      });
      return NextResponse.json({ error: "Stripe session is not paid" }, { status: 402 });
    }

    const settled = await completeBookingPaymentAtomic(db, {
      bookingId,
      provider: "stripe",
      providerPaymentId: String(stripeSession.payment_intent || stripeSession.id),
      paymentMethod: "card",
      idempotencyKey: `stripe_${stripeSession.id}`,
      providerOrderId: stripeSession.id,
      verifiedVia: "stripe_webhook",
    });

    return NextResponse.json({ ok: true, payment: settled });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid Stripe confirmation payload" },
      { status: 400 }
    );
  }
}
