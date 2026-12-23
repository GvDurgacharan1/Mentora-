"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  Lock,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { computeChargeUnits } from "@/lib/payments/providers";
import { StatusBadge } from "@/components/StatusBadge";
import type { Booking, Payment } from "@/types/database";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

export function StudentCheckoutClient({
  booking,
  initialPayment,
  studentName,
  studentEmail,
  discountPercent = 0,
  stripeSessionParam = null,
}: {
  booking: Booking;
  initialPayment: Payment | null;
  studentName: string;
  studentEmail: string;
  discountPercent?: number;
  stripeSessionParam?: string | null;
}) {
  const router = useRouter();
  const [payment, setPayment] = useState<Payment | null>(initialPayment);
  const [provider, setProvider] = useState<"razorpay" | "stripe">("razorpay");
  const [paymentMethod, setPaymentMethod] = useState<"upi" | "card" | "netbanking" | "wallet">("upi");
  const [idempotencyKey] = useState(() => `chk_${booking.id}_${Date.now()}`);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const sourceCurrency: "INR" | "USD" =
    String(booking.currency || "INR").toUpperCase() === "USD" ? "USD" : "INR";
  const effectiveAmount = useMemo(() => {
    const mult = 1 - Math.min(50, Math.max(0, discountPercent)) / 100;
    return Number((Number(booking.total_amount) * mult).toFixed(2));
  }, [booking.total_amount, discountPercent]);

  const inrPreview = useMemo(
    () => computeChargeUnits(effectiveAmount, "INR", sourceCurrency),
    [effectiveAmount, sourceCurrency]
  );
  const usdPreview = useMemo(
    () => computeChargeUnits(effectiveAmount, "USD", sourceCurrency),
    [effectiveAmount, sourceCurrency]
  );

  // Verify Stripe return session server-side if redirected from Stripe Checkout
  useEffect(() => {
    if (!stripeSessionParam || payment?.status === "paid") return;
    setLoading(true);
    fetch("/api/payments/stripe/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingId: booking.id, sessionId: stripeSessionParam }),
    })
      .then((res) => res.json().then((d) => ({ ok: res.ok, d })))
      .then(({ ok, d }) => {
        if (ok && d.payment) {
          setPayment(d.payment as Payment);
          setInfoMsg("Stripe payment verified cleanly by server.");
          router.refresh();
        } else {
          setError(d.error || "Stripe payment could not be verified.");
        }
      })
      .finally(() => setLoading(false));
  }, [booking.id, payment?.status, router, stripeSessionParam]);

  const runRazorpayVerification = async (
    orderId: string,
    paymentId: string,
    signature: string,
    method: string
  ) => {
    const verifyRes = await fetch("/api/payments/razorpay/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bookingId: booking.id,
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        paymentMethod: method,
        idempotencyKey,
      }),
    });
    const verifyData = await verifyRes.json();
    if (!verifyRes.ok) {
      throw new Error(verifyData.error || "Razorpay signature verification failed");
    }
    setPayment(verifyData.payment as Payment);
    setInfoMsg("Razorpay payment verified cryptographically & receipt generated!");
    router.refresh();
  };

  const handleCheckout = async (simulateFailure = false) => {
    setLoading(true);
    setError(null);
    setInfoMsg(null);

    try {
      const res = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: booking.id,
          provider,
          paymentMethod: provider === "stripe" ? "card" : paymentMethod,
          idempotencyKey,
          simulateFailure,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (data.payment) setPayment(data.payment as Payment);
        throw new Error(data.error || "Checkout failed");
      }

      if (data.idempotentHit && data.payment) {
        setPayment(data.payment as Payment);
        setInfoMsg("Existing verified payment preserved (idempotent check).");
        return;
      }

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      if (data.mode === "razorpay_live_test") {
        const launchRzp = () => {
          if (!window.Razorpay) {
            setError("Unable to load Razorpay Checkout script.");
            return;
          }
          const rzp = new window.Razorpay({
            key: data.keyId,
            amount: data.amountPaise,
            currency: "INR",
            name: "MENTORA Learning",
            description: `Session ${booking.booking_ref || booking.id.slice(0, 8)}`,
            order_id: data.orderId,
            prefill: { name: studentName, email: studentEmail },
            handler: async (resp: {
              razorpay_order_id: string;
              razorpay_payment_id: string;
              razorpay_signature: string;
            }) => {
              try {
                await runRazorpayVerification(
                  resp.razorpay_order_id,
                  resp.razorpay_payment_id,
                  resp.razorpay_signature,
                  paymentMethod
                );
              } catch (err) {
                setError(err instanceof Error ? err.message : "Verification error");
              }
            },
          });
          rzp.open();
        };

        if (window.Razorpay) {
          launchRzp();
        } else {
          const s = document.createElement("script");
          s.src = "https://checkout.razorpay.com/v1/checkout.js";
          s.onload = launchRzp;
          s.onerror = () => setError("Could not load Razorpay gateway widget.");
          document.body.appendChild(s);
        }
        return;
      }

      if (data.mode === "razorpay_simulated_test" && data.testChallenge) {
        await runRazorpayVerification(
          data.orderId,
          data.testChallenge.paymentId,
          data.testChallenge.signature,
          paymentMethod
        );
        return;
      }

      if (data.payment) {
        setPayment(data.payment as Payment);
        setInfoMsg("Test-mode payment verified on server!");
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment could not be processed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-5">
      {/* Left: Payment Method & Gateway Selection */}
      <div className="space-y-6 lg:col-span-3">
        {booking.status === "cancelled" || booking.status === "rejected" ? (
          <div className="space-y-4 rounded-3xl border border-amber-200 bg-white p-6 shadow-sm dark:border-amber-900/50 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-lg font-extrabold text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-6 w-6" /> Booking {booking.status === "rejected" ? "Declined" : "Cancelled"}
              </div>
              <StatusBadge status={booking.status} />
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {booking.cancellation_reason || "This appointment is no longer active and the reserved slot has been released."}
            </p>
            <div className="space-y-1.5 rounded-2xl bg-amber-50/60 p-4 text-xs dark:bg-amber-950/30">
              <div className="flex justify-between">
                <span>Policy Applied</span>
                <strong>{(booking.cancellation_policy_applied || "standard_policy").replace(/_/g, " ")}</strong>
              </div>
              <div className="flex justify-between">
                <span>Eligible Refund</span>
                <strong>₹{Number(booking.refund_amount ?? 0).toFixed(2)} {booking.currency || "INR"}</strong>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/teachers" className="rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-800">
                Book Another Teacher
              </Link>
              <Link href="/cancellation-policy" className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold hover:bg-slate-50 dark:border-slate-700">
                Read Cancellation Policy
              </Link>
              <Link href="/student/bookings" className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold hover:bg-slate-50 dark:border-slate-700">
                Back to My Bookings
              </Link>
            </div>
          </div>
        ) : (error || payment?.status === "failed") && payment?.status !== "paid" ? (
          <>
            <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div>
                <div className="font-bold">Payment Failed — Retry &amp; Recovery Available</div>
                <div className="mt-0.5">
                  {error || payment?.failure_reason || "Your last payment attempt declined. Choose another method below and retry safely using the same booking reservation."}
                </div>
              </div>
            </div>
            <div className="space-y-5 rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div>
                <h2 className="text-lg font-extrabold">Retry Payment — Choose Gateway &amp; Method</h2>
                <p className="text-xs text-slate-500">
                  Switch between Razorpay (INR / UPI / Cards / NetBanking) or Stripe (International Cards) to complete your booking.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setProvider("razorpay");
                    setPaymentMethod("upi");
                  }}
                  className={`rounded-2xl border p-4 text-left transition ${
                    provider === "razorpay"
                      ? "border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/20 dark:bg-blue-950/40"
                      : "border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold">Razorpay (India)</span>
                    <Smartphone className="h-4 w-4 text-blue-600" />
                  </div>
                  <div className="mt-1 text-xs text-slate-500">UPI, RuPay/Visa Cards, NetBanking • ₹{inrPreview.displayAmount.toFixed(0)} INR</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProvider("stripe");
                    setPaymentMethod("card");
                  }}
                  className={`rounded-2xl border p-4 text-left transition ${
                    provider === "stripe"
                      ? "border-purple-600 bg-purple-50/70 ring-2 ring-purple-600/20 dark:bg-purple-950/40"
                      : "border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold">Stripe (Global)</span>
                    <CreditCard className="h-4 w-4 text-purple-600" />
                  </div>
                  <div className="mt-1 text-xs text-slate-500">International Cards &amp; Apple/Google Pay • ₹{inrPreview.displayAmount.toFixed(2)} (${usdPreview.displayAmount.toFixed(2)} USD)</div>
                </button>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleCheckout(false)}
                  className="flex-1 rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 px-5 py-3 text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-60"
                >
                  {loading
                    ? "Retrying Gateway..."
                    : provider === "razorpay"
                    ? `Retry Payment ₹${inrPreview.displayAmount.toFixed(2)} INR via Razorpay`
                    : `Retry Payment ₹${inrPreview.displayAmount.toFixed(2)} ($${usdPreview.displayAmount.toFixed(2)} USD) via Stripe`}
                </button>
                <Link
                  href="/help-centre"
                  className="rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold hover:bg-slate-50 dark:border-slate-700"
                >
                  Need Payment Help?
                </Link>
              </div>
            </div>
          </>
        ) : payment?.status === "paid" ? (
          <div className="space-y-4 rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm dark:border-emerald-900/50 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-lg font-extrabold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-6 w-6" /> Booking Successful &amp; Payment Confirmed
              </div>
              <StatusBadge status="paid" />
            </div>
            <div className="space-y-2 rounded-2xl bg-emerald-50/50 p-4 text-xs dark:bg-emerald-950/20">
              <div className="flex justify-between">
                <span>Booking Reference</span>
                <strong className="font-mono">{booking.booking_ref || booking.id.slice(0, 8)}</strong>
              </div>
              <div className="flex justify-between">
                <span>Receipt Number</span>
                <strong className="font-mono">{payment.receipt_number || `RCPT-${payment.id.slice(0, 8)}`}</strong>
              </div>
              <div className="flex justify-between">
                <span>Gateway / Method</span>
                <strong className="uppercase">{payment.provider} ({payment.payment_method || "upi"})</strong>
              </div>
              <div className="flex justify-between">
                <span>Provider Transaction ID</span>
                <code className="font-mono">{payment.provider_payment_id}</code>
              </div>
              <div className="flex justify-between">
                <span>Verified Via</span>
                <strong>{payment.verified_via || "server"}</strong>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <a
                href={`/api/payments/${payment.id}/receipt`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-800"
              >
                <Download className="h-4 w-4" /> Download Official Receipt
              </a>
              <Link
                href="/student/classes"
                className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Go to Upcoming Classes
              </Link>
              <Link
                href="/student/bookings"
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold hover:bg-slate-50 dark:border-slate-700"
              >
                My Bookings
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-5 rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h2 className="text-lg font-extrabold">Select Payment Gateway &amp; Method</h2>
              <p className="text-xs text-slate-500">
                Choose Razorpay for Indian INR / UPI / NetBanking / Cards, or Stripe for international Cards.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setProvider("razorpay");
                  setPaymentMethod("upi");
                }}
                className={`rounded-2xl border p-4 text-left transition ${
                  provider === "razorpay"
                    ? "border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/20 dark:bg-blue-950/40"
                    : "border-slate-200 dark:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold">Razorpay (India)</span>
                  <Smartphone className="h-4 w-4 text-blue-600" />
                </div>
                <div className="mt-1 text-xs text-slate-500">UPI, RuPay/Visa Cards, NetBanking • ₹{inrPreview.displayAmount.toFixed(0)} INR</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setProvider("stripe");
                  setPaymentMethod("card");
                }}
                className={`rounded-2xl border p-4 text-left transition ${
                  provider === "stripe"
                    ? "border-purple-600 bg-purple-50/70 ring-2 ring-purple-600/20 dark:bg-purple-950/40"
                    : "border-slate-200 dark:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold">Stripe (Global)</span>
                  <CreditCard className="h-4 w-4 text-purple-600" />
                </div>
                <div className="mt-1 text-xs text-slate-500">International Cards &amp; Apple/Google Pay • ₹{inrPreview.displayAmount.toFixed(2)} (${usdPreview.displayAmount.toFixed(2)} USD)</div>
              </button>
            </div>

            {provider === "razorpay" && (
              <div>
                <div className="mb-2 text-xs font-bold text-slate-700 dark:text-slate-300">Razorpay Payment Method</div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      ["upi", "UPI / QR"],
                      ["card", "Debit / Credit Card"],
                      ["netbanking", "NetBanking"],
                      ["wallet", "Wallets"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setPaymentMethod(val)}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                        paymentMethod === val
                          ? "border-blue-600 bg-blue-700 text-white"
                          : "border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-2xl bg-slate-50 p-3.5 text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                Zero raw card details are stored on MENTORA servers. All payments verify HMAC-SHA256 signatures and webhooks with an idempotency key before confirming settlement.
              </span>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleCheckout(false)}
                className="flex-1 rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 px-5 py-3 text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-60"
              >
                {loading
                  ? "Verifying with Gateway..."
                  : provider === "razorpay"
                  ? `Pay ₹${inrPreview.displayAmount.toFixed(2)} INR via Razorpay`
                  : `Pay ₹${inrPreview.displayAmount.toFixed(2)} ($${usdPreview.displayAmount.toFixed(2)} USD) via Stripe`}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleCheckout(true)}
                className="rounded-xl border border-red-200 px-4 py-3 text-xs font-bold text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
              >
                Test Payment Failure
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right: Booking Price Breakdown */}
      <div className="space-y-4 rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2 lg:self-start">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold">Booking Summary</h3>
          {payment && <StatusBadge status={payment.status} />}
        </div>
        <div className="space-y-2.5 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500">Booking Reference</span>
            <strong className="font-mono">{booking.booking_ref || booking.id.slice(0, 8)}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Subject</span>
            <strong>{booking.subjects?.name || "Tutoring Session"}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Educator</span>
            <strong>{booking.teacher?.full_name || "Educator"}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Duration</span>
            <span>{booking.duration_minutes} minutes</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Session Price</span>
            <span>₹{computeChargeUnits(Number(booking.total_amount), "INR", sourceCurrency).displayAmount.toFixed(2)} INR</span>
          </div>
          {discountPercent > 0 && (
            <div className="flex justify-between text-emerald-600">
              <span>Subscription Benefit ({discountPercent}% off)</span>
              <span>
                -₹
                {(
                  computeChargeUnits(Number(booking.total_amount), "INR", sourceCurrency).displayAmount -
                  inrPreview.displayAmount
                ).toFixed(2)}{" "}
                INR
              </span>
            </div>
          )}
          <div className="flex justify-between border-t border-slate-100 pt-2.5 text-sm font-extrabold dark:border-slate-800">
            <span>Total Due</span>
            <div className="text-right">
              <div className="text-blue-700 dark:text-cyan-400">
                ₹{inrPreview.displayAmount.toFixed(2)} INR
              </div>
              {provider === "stripe" && (
                <div className="text-[11px] font-normal text-slate-400">(${usdPreview.displayAmount.toFixed(2)} USD Stripe charge)</div>
              )}
            </div>
          </div>
        </div>
        <Link href="/cancellation-policy" className="flex items-center gap-1.5 rounded-xl bg-blue-50/70 p-3 text-[11px] text-blue-800 hover:bg-blue-100/70 dark:bg-blue-950/30 dark:text-cyan-300">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span className="underline">Protected by MENTORA Refund &amp; Cancellation Policy</span>
        </Link>
      </div>
    </div>
  );
}
