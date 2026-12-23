import crypto from "node:crypto";

const USD_TO_INR_RATE = 84;

export function getRazorpayVerificationSecret(): string {
  return (
    process.env.RAZORPAY_KEY_SECRET ||
    process.env.FIREBASE_PRIVATE_KEY?.slice(0, 48) ||
    "mentora-razorpay-test-secret"
  );
}

/**
 * Computes Razorpay HMAC-SHA256 payment verification signature.
 * Equivalent to crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex").
 */
export function computeRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  secret: string
): string {
  return crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
}

export function verifyRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string
): boolean {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = computeRazorpayPaymentSignature(orderId, paymentId, secret);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string
): boolean {
  if (!rawBody || !signatureHeader || !webhookSecret) return false;
  const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signatureHeader.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyStripeWebhookSignature(
  rawBody: string,
  stripeSignatureHeader: string,
  webhookSecret: string
): boolean {
  if (!rawBody || !stripeSignatureHeader || !webhookSecret) return false;
  const parts = stripeSignatureHeader.split(",").map((s) => s.trim());
  const t = parts.find((p) => p.startsWith("t="))?.slice(2);
  const v1 = parts.find((p) => p.startsWith("v1="))?.slice(3);
  if (!t || !v1) return false;

  const signedPayload = `${t}.${rawBody}`;
  const expected = crypto.createHmac("sha256", webhookSecret).update(signedPayload).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(v1, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Converts booking amount (INR or USD) into INR (paise) or USD (cents) sub-units.
 * Preserves legacy USD->INR conversion when sourceCurrency is "USD".
 */
export function computeChargeUnits(
  amount: number,
  targetCurrency: "INR" | "USD",
  sourceCurrency: "INR" | "USD" = "USD"
) {
  const safeAmount = Math.max(0, Number(amount) || 0);
  if (targetCurrency === "INR") {
    const displayInr =
      sourceCurrency === "INR"
        ? Number(safeAmount.toFixed(2))
        : Number((safeAmount * USD_TO_INR_RATE).toFixed(2));
    return {
      currency: "INR" as const,
      displayAmount: displayInr,
      smallestUnits: Math.max(100, Math.round(displayInr * 100)),
    };
  }
  const displayUsd =
    sourceCurrency === "INR"
      ? Number((safeAmount / USD_TO_INR_RATE).toFixed(2))
      : Number(safeAmount.toFixed(2));
  return {
    currency: "USD" as const,
    displayAmount: displayUsd,
    smallestUnits: Math.max(50, Math.round(displayUsd * 100)),
  };
}

/**
 * Computes Teacher Financials accurately from payments, bookings, refunds, and payouts.
 */
export function summarizeTeacherEarnings(
  payments: Array<{ status: string; amount: number; platform_fee: number; teacher_payout: number; booking_id: string }>,
  completedBookingIds: Set<string>,
  processedRefunds: Array<{ amount: number }>,
  payouts: Array<{ amount: number; status: string }>
) {
  const paidPayments = payments.filter((p) => p.status === "paid");
  const grossEarnings = paidPayments.reduce((s, p) => s + Number(p.amount), 0);
  const commissionTotal = paidPayments.reduce((s, p) => s + Number(p.platform_fee), 0);
  const totalNetEarnings = paidPayments.reduce((s, p) => s + Number(p.teacher_payout), 0);

  const completedNet = paidPayments
    .filter((p) => completedBookingIds.has(p.booking_id))
    .reduce((s, p) => s + Number(p.teacher_payout), 0);

  const pendingEarnings = Math.max(0, totalNetEarnings - completedNet);
  const refundAdjustments = processedRefunds.reduce((s, r) => s + Number(r.amount), 0);
  const payoutTotal = payouts
    .filter((po) => ["pending", "processing", "paid"].includes(po.status))
    .reduce((s, po) => s + Number(po.amount), 0);

  const availableBalance = Math.max(0, completedNet - refundAdjustments - payoutTotal);
  const completedPaidSessionsCount = paidPayments.filter((p) => completedBookingIds.has(p.booking_id)).length;

  return {
    grossEarnings: Number(grossEarnings.toFixed(2)),
    commissionTotal: Number(commissionTotal.toFixed(2)),
    totalNetEarnings: Number(totalNetEarnings.toFixed(2)),
    pendingEarnings: Number(pendingEarnings.toFixed(2)),
    refundAdjustments: Number(refundAdjustments.toFixed(2)),
    payoutTotal: Number(payoutTotal.toFixed(2)),
    availableBalance: Number(availableBalance.toFixed(2)),
    completedPaidSessionsCount,
  };
}
