import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getFirebaseConfig } from "@/lib/env";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { getActiveSubscriptionForUser } from "@/lib/firebase/serverStore";
import { completeBookingPaymentAtomic, failBookingPaymentAtomic } from "@/lib/firebase/transactions";
import {
  computeChargeUnits,
  computeRazorpayPaymentSignature,
  getRazorpayVerificationSecret,
} from "@/lib/payments/providers";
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
      provider = "razorpay",
      paymentMethod = "upi",
      idempotencyKey,
      simulateFailure = false,
    } = await request.json();

    if (!bookingId) {
      return NextResponse.json({ error: "bookingId is required" }, { status: 400 });
    }

    const bookingSnap = await db.collection(COLLECTIONS.BOOKINGS).doc(String(bookingId)).get();
    if (!bookingSnap.exists) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }
    const booking = { id: bookingSnap.id, ...bookingSnap.data() } as Booking;
    if (booking.student_id !== session.uid) {
      return NextResponse.json({ error: "Forbidden: booking belongs to another student" }, { status: 403 });
    }

    const payRef = db.collection(COLLECTIONS.PAYMENTS).doc(`pay_${booking.id}`);
    const existingSnap = await payRef.get();
    const existingPay = existingSnap.exists ? ({ id: existingSnap.id, ...existingSnap.data() } as Payment) : null;

    if (existingPay?.status === "paid") {
      return NextResponse.json({ ok: true, idempotentHit: true, payment: existingPay, mode: existingPay.provider });
    }

    const safeKey = idempotencyKey || `pay_${booking.id}_${session.uid}`;

    const activeSub = await getActiveSubscriptionForUser(db, session.uid);
    const rawDiscount = Number(activeSub?.subscription_plans?.discount_percent ?? 0);
    const discountMultiplier = 1 - Math.min(50, Math.max(0, rawDiscount)) / 100;
    const effectiveAmount = Number((Number(booking.total_amount) * discountMultiplier).toFixed(2));
    const sourceCurrency: "INR" | "USD" =
      String(booking.currency || "INR").toUpperCase() === "USD" ? "USD" : "INR";

    if (simulateFailure) {
      const failedPay = await failBookingPaymentAtomic(db, {
        bookingId: booking.id,
        reason: "Simulated test-mode bank decline (insufficient funds / UPI timeout)",
        provider,
        paymentMethod,
      });
      return NextResponse.json(
        { error: "Payment declined by test gateway. You can safely retry checkout.", payment: failedPay },
        { status: 402 }
      );
    }

    const cfg = getFirebaseConfig();

    // 1. Razorpay Indian Transactions (INR / UPI / Cards / NetBanking)
    if (provider === "razorpay") {
      const charge = computeChargeUnits(effectiveAmount, "INR", sourceCurrency);
      let orderId = `order_test_${crypto.randomBytes(6).toString("hex")}`;
      let mode: "razorpay_live_test" | "razorpay_simulated_test" = "razorpay_simulated_test";

      if (cfg.isRazorpayConfigured && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
        const basic = Buffer.from(
          `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
        ).toString("base64");
        const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
          method: "POST",
          headers: {
            Authorization: `Basic ${basic}`,
            "Content-Type": "application/json",
            "X-Idempotency-Key": safeKey,
          },
          body: JSON.stringify({
            amount: charge.smallestUnits,
            currency: "INR",
            receipt: booking.booking_ref || booking.id.slice(0, 12),
            notes: { booking_id: booking.id, student_id: session.uid },
          }),
        });
        const rzpJson = await rzpRes.json();
        if (!rzpRes.ok || !rzpJson.id) {
          const reason = rzpJson?.error?.description || "Razorpay order creation failed";
          await failBookingPaymentAtomic(db, {
            bookingId: booking.id,
            reason,
            provider: "razorpay",
            paymentMethod,
          });
          return NextResponse.json({ error: reason }, { status: 400 });
        }
        orderId = rzpJson.id;
        mode = "razorpay_live_test";
      }

      // Persist order ID on pending payment; NEVER mark paid until /verify or webhook confirms signature
      await payRef.set(
        {
          id: payRef.id,
          booking_id: booking.id,
          student_id: booking.student_id,
          teacher_id: booking.teacher_id,
          amount: effectiveAmount,
          platform_fee: booking.platform_fee,
          teacher_payout: booking.teacher_net_amount,
          currency: booking.currency || "INR",
          provider: "razorpay",
          payment_method: paymentMethod,
          provider_order_id: orderId,
          idempotency_key: safeKey,
          status: "pending",
          created_at: existingPay?.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { merge: true }
      );

      const testPaymentId = `pay_test_${crypto.randomBytes(6).toString("hex")}`;
      const testSignature =
        mode === "razorpay_simulated_test"
          ? computeRazorpayPaymentSignature(orderId, testPaymentId, getRazorpayVerificationSecret())
          : null;

      return NextResponse.json({
        ok: true,
        mode,
        provider: "razorpay",
        keyId: cfg.razorpayKeyId || "rzp_test_mentora_key",
        orderId,
        amountPaise: charge.smallestUnits,
        amountInr: charge.displayAmount,
        usdEquivalent:
          sourceCurrency === "INR"
            ? computeChargeUnits(effectiveAmount, "USD", "INR").displayAmount
            : effectiveAmount,
        discountPercent: rawDiscount,
        currency: "INR",
        bookingRef: booking.booking_ref,
        testChallenge: testSignature ? { paymentId: testPaymentId, signature: testSignature } : null,
      });
    }

    // 2. Stripe International Provider
    if (provider === "stripe") {
      if (cfg.isStripeConfigured && process.env.STRIPE_SECRET_KEY) {
        const charge = computeChargeUnits(effectiveAmount, "USD", sourceCurrency);
        const params = new URLSearchParams();
        params.set("mode", "payment");
        params.set("success_url", `${cfg.appUrl}/student/checkout/${booking.id}?stripe_session={CHECKOUT_SESSION_ID}`);
        params.set("cancel_url", `${cfg.appUrl}/student/checkout/${booking.id}?cancelled=1`);
        params.set("line_items[0][price_data][currency]", "usd");
        params.set("line_items[0][price_data][unit_amount]", String(charge.smallestUnits));
        params.set("line_items[0][price_data][product_data][name]", `MENTORA Session ${booking.booking_ref || ""}`);
        params.set("line_items[0][quantity]", "1");
        params.set("metadata[booking_id]", booking.id);
        params.set("metadata[idempotency_key]", safeKey);

        const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
            "Content-Type": "application/x-www-form-urlencoded",
            "Idempotency-Key": safeKey,
          },
          body: params.toString(),
        });
        const stripeData = await stripeRes.json();
        if (!stripeRes.ok) {
          const failReason = stripeData?.error?.message || "Stripe checkout failed";
          await failBookingPaymentAtomic(db, {
            bookingId: booking.id,
            reason: failReason,
            provider: "stripe",
            paymentMethod: "card",
          });
          return NextResponse.json({ error: failReason }, { status: 400 });
        }

        await payRef.set(
          {
            provider: "stripe",
            payment_method: "card",
            provider_order_id: stripeData.id,
            idempotency_key: safeKey,
            updated_at: new Date().toISOString(),
          },
          { merge: true }
        );

        return NextResponse.json({ ok: true, mode: "stripe_checkout", checkoutUrl: stripeData.url, sessionId: stripeData.id });
      }

      const testSessionId = `cs_test_${crypto.randomBytes(6).toString("hex")}`;
      await payRef.set(
        {
          provider: "stripe",
          payment_method: "card",
          provider_order_id: testSessionId,
          idempotency_key: safeKey,
          updated_at: new Date().toISOString(),
        },
        { merge: true }
      );

      const settled = await completeBookingPaymentAtomic(db, {
        bookingId: booking.id,
        provider: "stripe",
        providerPaymentId: `pi_test_${crypto.randomBytes(5).toString("hex")}`,
        paymentMethod: "card",
        idempotencyKey: safeKey,
        providerOrderId: testSessionId,
        verifiedVia: "sandbox_server",
      });

      return NextResponse.json({ ok: true, mode: "stripe_test", payment: settled });
    }

    // 3. Built-in Sandbox Test Mode
    const settled = await completeBookingPaymentAtomic(db, {
      bookingId: booking.id,
      provider: "sandbox",
      providerPaymentId: `sbx_${crypto.randomBytes(6).toString("hex")}`,
      paymentMethod: paymentMethod || "sandbox",
      idempotencyKey: safeKey,
      verifiedVia: "sandbox_server",
    });

    return NextResponse.json({ ok: true, payment: settled, mode: "sandbox" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid payment request" },
      { status: 400 }
    );
  }
}
