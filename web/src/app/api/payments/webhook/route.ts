import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { completeBookingPaymentAtomic, failBookingPaymentAtomic } from "@/lib/firebase/transactions";
import { verifyRazorpayWebhookSignature, verifyStripeWebhookSignature } from "@/lib/payments/providers";
import type { Payment } from "@/types/database";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const rzpSig = request.headers.get("x-razorpay-signature");
  const stripeSig = request.headers.get("stripe-signature");

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  // 1. Razorpay Webhook Handler
  if (rzpSig) {
    const rzpSecret = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET || "";
    if (!verifyRazorpayWebhookSignature(rawBody, rzpSig, rzpSecret)) {
      return NextResponse.json({ error: "Invalid Razorpay webhook signature" }, { status: 401 });
    }

    const event = JSON.parse(rawBody);
    const paymentEntity = event?.payload?.payment?.entity;
    const orderId: string | undefined = paymentEntity?.order_id;
    const paymentId: string | undefined = paymentEntity?.id;
    const method: string = paymentEntity?.method || "upi";

    if (!orderId) return NextResponse.json({ ok: true, ignored: true });

    const paySnap = await db
      .collection(COLLECTIONS.PAYMENTS)
      .where("provider_order_id", "==", orderId)
      .limit(1)
      .get();

    if (paySnap.empty) return NextResponse.json({ ok: true, ignored: true });
    const existingPay = paySnap.docs[0].data() as Payment;

    if (event.event === "payment.captured" && existingPay.status !== "paid") {
      await completeBookingPaymentAtomic(db, {
        bookingId: existingPay.booking_id,
        provider: "razorpay",
        providerPaymentId: paymentId || orderId,
        paymentMethod: method,
        idempotencyKey: existingPay.idempotency_key || `rzp_wh_${paymentId || orderId}`,
        providerOrderId: orderId,
        verifiedVia: "razorpay_webhook",
      });
    } else if (event.event === "payment.failed" && existingPay.status !== "paid") {
      await failBookingPaymentAtomic(db, {
        bookingId: existingPay.booking_id,
        reason: paymentEntity?.error_description || "Razorpay payment failed",
        provider: "razorpay",
        paymentMethod: method,
      });
    }

    return NextResponse.json({ ok: true, provider: "razorpay" });
  }

  // 2. Stripe Webhook Handler
  if (stripeSig) {
    const stripeSecret = process.env.STRIPE_WEBHOOK_SECRET || "";
    if (!verifyStripeWebhookSignature(rawBody, stripeSig, stripeSecret)) {
      return NextResponse.json({ error: "Invalid Stripe webhook signature" }, { status: 401 });
    }

    const event = JSON.parse(rawBody);
    const obj = event?.data?.object;
    const bookingId: string | undefined = obj?.metadata?.booking_id;
    if (!bookingId) return NextResponse.json({ ok: true, ignored: true });

    const paySnap = await db.collection(COLLECTIONS.PAYMENTS).doc(`pay_${bookingId}`).get();
    if (!paySnap.exists) return NextResponse.json({ ok: true, ignored: true });
    const existingPay = paySnap.data() as Payment;

    if (event.type === "checkout.session.completed" && existingPay.status !== "paid") {
      await completeBookingPaymentAtomic(db, {
        bookingId,
        provider: "stripe",
        providerPaymentId: String(obj.payment_intent || obj.id),
        paymentMethod: "card",
        idempotencyKey: `stripe_wh_${obj.id}`,
        providerOrderId: obj.id,
        verifiedVia: "stripe_webhook",
      });
    } else if (event.type === "payment_intent.payment_failed" && existingPay.status !== "paid") {
      await failBookingPaymentAtomic(db, {
        bookingId,
        reason: obj?.last_payment_error?.message || "Stripe payment failed",
        provider: "stripe",
        paymentMethod: "card",
      });
    }

    return NextResponse.json({ ok: true, provider: "stripe" });
  }

  return NextResponse.json({ error: "Missing webhook signature header" }, { status: 400 });
}
