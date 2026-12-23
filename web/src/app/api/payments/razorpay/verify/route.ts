import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { completeBookingPaymentAtomic, failBookingPaymentAtomic } from "@/lib/firebase/transactions";
import { getRazorpayVerificationSecret, verifyRazorpayPaymentSignature } from "@/lib/payments/providers";
import type { Booking, Payment } from "@/types/database";

export async function POST(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  try {
    const {
      bookingId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      paymentMethod = "upi",
      idempotencyKey,
    } = await request.json();

    if (!bookingId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return NextResponse.json(
        { error: "bookingId, razorpay_order_id, razorpay_payment_id, and razorpay_signature are required" },
        { status: 400 }
      );
    }

    const bookingSnap = await db.collection(COLLECTIONS.BOOKINGS).doc(String(bookingId)).get();
    const booking = bookingSnap.exists ? (bookingSnap.data() as Booking) : null;
    if (!booking || booking.student_id !== session.uid) {
      return NextResponse.json({ error: "Forbidden: booking access denied" }, { status: 403 });
    }

    const paySnap = await db.collection(COLLECTIONS.PAYMENTS).doc(`pay_${bookingId}`).get();
    if (!paySnap.exists) {
      return NextResponse.json({ error: "Payment record not found" }, { status: 404 });
    }
    const payRow = paySnap.data() as Payment;

    if (payRow.status === "paid") {
      return NextResponse.json({ ok: true, idempotentHit: true, payment: payRow });
    }

    if (payRow.provider_order_id && payRow.provider_order_id !== razorpay_order_id) {
      return NextResponse.json({ error: "Order ID mismatch detected during verification" }, { status: 400 });
    }

    const valid = verifyRazorpayPaymentSignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      getRazorpayVerificationSecret()
    );

    if (!valid) {
      await failBookingPaymentAtomic(db, {
        bookingId,
        reason: "Cryptographic Razorpay payment signature mismatch",
        provider: "razorpay",
        paymentMethod,
      });
      return NextResponse.json({ error: "Invalid Razorpay payment signature" }, { status: 400 });
    }

    const settled = await completeBookingPaymentAtomic(db, {
      bookingId,
      provider: "razorpay",
      providerPaymentId: razorpay_payment_id,
      paymentMethod,
      idempotencyKey: idempotencyKey || payRow.idempotency_key || `rzp_${razorpay_payment_id}`,
      providerOrderId: razorpay_order_id,
      verifiedVia: "razorpay_signature",
    });

    return NextResponse.json({ ok: true, payment: settled });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid verification payload" },
      { status: 400 }
    );
  }
}
