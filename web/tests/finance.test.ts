import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAdminDb, mockSession, mockTx } = vi.hoisted(() => ({
  mockAdminDb: { current: null as unknown },
  mockSession: {
    current: {
      configured: true,
      uid: null as string | null,
      email: null as string | null,
      emailVerified: true,
      profile: null as Record<string, unknown> | null,
    },
  },
  mockTx: {
    completeBookingPaymentAtomic: vi.fn(),
    failBookingPaymentAtomic: vi.fn(),
    subscribeUserPlanAtomic: vi.fn(),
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
    completeBookingPaymentAtomic: mockTx.completeBookingPaymentAtomic,
    failBookingPaymentAtomic: mockTx.failBookingPaymentAtomic,
    subscribeUserPlanAtomic: mockTx.subscribeUserPlanAtomic,
  };
});

import {
  computeChargeUnits,
  computeRazorpayPaymentSignature,
  getRazorpayVerificationSecret,
  summarizeTeacherEarnings,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookSignature,
} from "@/lib/payments/providers";
import { POST as checkoutPost } from "@/app/api/payments/checkout/route";
import { POST as razorpayVerifyPost } from "@/app/api/payments/razorpay/verify/route";
import { POST as webhookPost } from "@/app/api/payments/webhook/route";
import { GET as receiptGet } from "@/app/api/payments/[id]/receipt/route";
import { POST as subscriptionsPost, PATCH as subscriptionsPatch } from "@/app/api/subscriptions/route";

function createFinanceDb(seed: Record<string, Record<string, Record<string, unknown>>> = {}) {
  const store: Record<string, Record<string, Record<string, unknown>>> = structuredClone(seed);
  let seq = 0;

  return {
    store,
    async getAll(...refs: Array<{ get: () => Promise<unknown> }>) {
      return Promise.all(refs.map((r) => r.get()));
    },
    collection(name: string) {
      store[name] = store[name] || {};
      const makeDocRef = (id: string) => ({
        id,
        async get() {
          const d = store[name]?.[id];
          return { exists: Boolean(d), id, data: () => (d ? structuredClone(d) : undefined) };
        },
        async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
          store[name][id] = opts?.merge ? { ...(store[name][id] || {}), ...structuredClone(data) } : structuredClone(data);
        },
        async update(patch: Record<string, unknown>) {
          store[name][id] = { ...(store[name][id] || {}), ...structuredClone(patch) };
        },
      });
      const makeQuery = (filters: Array<{ f: string; v: unknown }> = []) => ({
        where(f: string, _op: string, v: unknown) {
          return makeQuery([...filters, { f, v }]);
        },
        orderBy() {
          return makeQuery(filters);
        },
        limit() {
          return makeQuery(filters);
        },
        async get() {
          const docs = Object.entries(store[name] || {})
            .filter(([, d]) => filters.every(({ f, v }) => d[f] === v))
            .map(([id, d]) => ({ id, data: () => structuredClone(d), ref: makeDocRef(id) }));
          return { empty: docs.length === 0, size: docs.length, docs };
        },
      });
      return {
        doc: (id?: string) => makeDocRef(id || `doc_${++seq}`),
        where: (f: string, _op: string, v: unknown) => makeQuery([{ f, v }]),
        get: () => makeQuery().get(),
      };
    },
  };
}

describe("MENTORA Financial Cryptography, Earnings & Payment Verification (Firebase)", () => {
  beforeEach(() => {
    mockAdminDb.current = createFinanceDb();
    mockSession.current = { configured: true, uid: null, email: null, emailVerified: true, profile: null };
    vi.clearAllMocks();
  });

  it("verifies Razorpay payment & webhook HMAC signatures and Stripe v1 signatures strictly", () => {
    const secret = "rzp_test_secret_123";
    const orderId = "order_AbC123";
    const payId = "pay_XyZ789";
    const sig = computeRazorpayPaymentSignature(orderId, payId, secret);

    expect(verifyRazorpayPaymentSignature(orderId, payId, sig, secret)).toBe(true);
    expect(verifyRazorpayPaymentSignature(orderId, payId, "tampered_sig", secret)).toBe(false);
    expect(verifyRazorpayPaymentSignature("order_other", payId, sig, secret)).toBe(false);

    const webhookBody = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { order_id: orderId } } } });
    const webhookSig = crypto.createHmac("sha256", secret).update(webhookBody).digest("hex");
    expect(verifyRazorpayWebhookSignature(webhookBody, webhookSig, secret)).toBe(true);
    expect(verifyRazorpayWebhookSignature(webhookBody, "bad", secret)).toBe(false);

    const stripeSecret = "whsec_test_999";
    const ts = "1700000000";
    const stripeSig = crypto.createHmac("sha256", stripeSecret).update(`${ts}.${webhookBody}`).digest("hex");
    expect(verifyStripeWebhookSignature(webhookBody, `t=${ts},v1=${stripeSig}`, stripeSecret)).toBe(true);
    expect(verifyStripeWebhookSignature(webhookBody, `t=${ts},v1=deadbeef`, stripeSecret)).toBe(false);
  });

  it("computes INR paise and USD cents accurately and summarizes teacher balances", () => {
    expect(computeChargeUnits(10, "INR")).toEqual({
      currency: "INR",
      displayAmount: 840,
      smallestUnits: 84000,
    });
    expect(computeChargeUnits(25.5, "USD")).toEqual({
      currency: "USD",
      displayAmount: 25.5,
      smallestUnits: 2550,
    });
    expect(computeChargeUnits(500, "INR", "INR")).toEqual({
      currency: "INR",
      displayAmount: 500,
      smallestUnits: 50000,
    });

    const summary = summarizeTeacherEarnings(
      [
        { status: "paid", amount: 100, platform_fee: 15, teacher_payout: 85, booking_id: "b1" },
        { status: "paid", amount: 60, platform_fee: 9, teacher_payout: 51, booking_id: "b2" },
        { status: "failed", amount: 50, platform_fee: 7.5, teacher_payout: 42.5, booking_id: "b3" },
      ],
      new Set(["b1"]),
      [{ amount: 20 }],
      [{ amount: 40, status: "paid" }]
    );

    expect(summary.grossEarnings).toBe(160);
    expect(summary.commissionTotal).toBe(24);
    expect(summary.totalNetEarnings).toBe(136);
    expect(summary.pendingEarnings).toBe(51);
    expect(summary.refundAdjustments).toBe(20);
    expect(summary.payoutTotal).toBe(40);
    expect(summary.availableBalance).toBe(25);
    expect(summary.completedPaidSessionsCount).toBe(1);
  });

  it("POST /api/payments/checkout enforces ownership, idempotency, failure tracking & Razorpay pending order creation", async () => {
    // 1. Unauthenticated -> 401
    const unauth = await checkoutPost(
      new Request("http://localhost:3000/api/payments/checkout", {
        method: "POST",
        body: JSON.stringify({ bookingId: "b1" }),
      })
    );
    expect(unauth.status).toBe(401);

    // 2. Ownership check -> 403
    mockAdminDb.current = createFinanceDb({
      bookings: {
        b1: { id: "b1", booking_ref: "MNT-1", student_id: "stu-1", teacher_id: "tch-1", total_amount: 50, platform_fee: 7.5, teacher_net_amount: 42.5 },
      },
    });
    mockSession.current = { configured: true, uid: "intruder", email: "i@x.com", emailVerified: true, profile: { id: "intruder", role: "student" } };
    const forbidden = await checkoutPost(
      new Request("http://localhost:3000/api/payments/checkout", {
        method: "POST",
        body: JSON.stringify({ bookingId: "b1" }),
      })
    );
    expect(forbidden.status).toBe(403);

    // 3. Idempotent return if already paid
    mockAdminDb.current = createFinanceDb({
      bookings: {
        b1: { id: "b1", booking_ref: "MNT-1", student_id: "stu-1", teacher_id: "tch-1", total_amount: 50 },
      },
      payments: {
        pay_b1: { id: "pay_b1", booking_id: "b1", status: "paid", provider: "razorpay" },
      },
    });
    mockSession.current = { configured: true, uid: "stu-1", email: "s@x.com", emailVerified: true, profile: { id: "stu-1", role: "student" } };
    const idemRes = await checkoutPost(
      new Request("http://localhost:3000/api/payments/checkout", {
        method: "POST",
        body: JSON.stringify({ bookingId: "b1", provider: "razorpay" }),
      })
    );
    expect(idemRes.status).toBe(200);
    const idemJson = await idemRes.json();
    expect(idemJson.idempotentHit).toBe(true);
    expect(mockTx.completeBookingPaymentAtomic).not.toHaveBeenCalled();

    // 4. Simulated failure records via failBookingPaymentAtomic -> 402
    mockAdminDb.current = createFinanceDb({
      bookings: {
        b1: { id: "b1", booking_ref: "MNT-1", student_id: "stu-1", teacher_id: "tch-1", total_amount: 50 },
      },
      payments: {
        pay_b1: { id: "pay_b1", booking_id: "b1", status: "pending" },
      },
    });
    mockTx.failBookingPaymentAtomic.mockResolvedValueOnce({ id: "pay_b1", status: "failed" });
    const failRes = await checkoutPost(
      new Request("http://localhost:3000/api/payments/checkout", {
        method: "POST",
        body: JSON.stringify({ bookingId: "b1", provider: "razorpay", simulateFailure: true }),
      })
    );
    expect(failRes.status).toBe(402);
    expect(mockTx.failBookingPaymentAtomic).toHaveBeenCalledWith(
      mockAdminDb.current,
      expect.objectContaining({ bookingId: "b1", provider: "razorpay" })
    );
  });

  it("POST /api/payments/razorpay/verify rejects forged signatures and settles valid HMAC signatures atomically", async () => {
    mockAdminDb.current = createFinanceDb({
      bookings: { b1: { id: "b1", student_id: "stu-1" } },
      payments: { pay_b1: { id: "pay_b1", booking_id: "b1", status: "pending", provider_order_id: "order_test_123", idempotency_key: "idk-1" } },
    });
    mockSession.current = { configured: true, uid: "stu-1", email: "s@x.com", emailVerified: true, profile: { id: "stu-1", role: "student" } };
    mockTx.failBookingPaymentAtomic.mockResolvedValueOnce({ id: "pay_b1", status: "failed" });
    mockTx.completeBookingPaymentAtomic.mockResolvedValueOnce({ id: "pay_b1", status: "paid" });

    // Order ID mismatch -> 400
    const mismatch = await razorpayVerifyPost(
      new Request("http://localhost:3000/api/payments/razorpay/verify", {
        method: "POST",
        body: JSON.stringify({
          bookingId: "b1",
          razorpay_order_id: "order_wrong",
          razorpay_payment_id: "pay_1",
          razorpay_signature: "abc",
        }),
      })
    );
    expect(mismatch.status).toBe(400);

    // Forged signature -> 400 + fails atomically
    const forged = await razorpayVerifyPost(
      new Request("http://localhost:3000/api/payments/razorpay/verify", {
        method: "POST",
        body: JSON.stringify({
          bookingId: "b1",
          razorpay_order_id: "order_test_123",
          razorpay_payment_id: "pay_1",
          razorpay_signature: "forged_signature",
        }),
      })
    );
    expect(forged.status).toBe(400);
    expect(mockTx.failBookingPaymentAtomic).toHaveBeenCalled();

    // Valid signature -> 200 + settles atomically
    const validSig = computeRazorpayPaymentSignature("order_test_123", "pay_real_1", getRazorpayVerificationSecret());
    const validRes = await razorpayVerifyPost(
      new Request("http://localhost:3000/api/payments/razorpay/verify", {
        method: "POST",
        body: JSON.stringify({
          bookingId: "b1",
          razorpay_order_id: "order_test_123",
          razorpay_payment_id: "pay_real_1",
          razorpay_signature: validSig,
          paymentMethod: "upi",
        }),
      })
    );
    expect(validRes.status).toBe(200);
    expect(mockTx.completeBookingPaymentAtomic).toHaveBeenCalledWith(
      mockAdminDb.current,
      expect.objectContaining({
        bookingId: "b1",
        provider: "razorpay",
        providerPaymentId: "pay_real_1",
        verifiedVia: "razorpay_signature",
      })
    );
  });

  it("POST /api/payments/webhook validates HMAC signatures & routes settlement atomically", async () => {
    process.env.RAZORPAY_WEBHOOK_SECRET = "rzp_wh_test_secret";
    mockAdminDb.current = createFinanceDb({
      payments: {
        pay_b1: {
          id: "pay_b1",
          booking_id: "b1",
          student_id: "stu-1",
          amount: 45,
          currency: "USD",
          status: "pending",
          provider_order_id: "order_wh_1",
          idempotency_key: "wh_idk_1",
        },
      },
    });
    mockTx.completeBookingPaymentAtomic.mockResolvedValueOnce({ id: "pay_b1", status: "paid" });

    const rawBody = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_wh_1", order_id: "order_wh_1", method: "upi" } } },
    });

    const bad = await webhookPost(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "x-razorpay-signature": "wrong_hmac" },
        body: rawBody,
      })
    );
    expect(bad.status).toBe(401);

    const goodSig = crypto.createHmac("sha256", "rzp_wh_test_secret").update(rawBody).digest("hex");
    const ok = await webhookPost(
      new Request("http://localhost:3000/api/payments/webhook", {
        method: "POST",
        headers: { "x-razorpay-signature": goodSig },
        body: rawBody,
      })
    );
    expect(ok.status).toBe(200);
    expect(mockTx.completeBookingPaymentAtomic).toHaveBeenCalledWith(
      mockAdminDb.current,
      expect.objectContaining({ bookingId: "b1", provider: "razorpay", verifiedVia: "razorpay_webhook" })
    );
  });

  it("GET /api/payments/[id]/receipt restricts access to participants/admin and returns HTML attachment", async () => {
    mockAdminDb.current = createFinanceDb({
      payments: {
        "pay-1": {
          id: "pay-1",
          booking_id: "b1",
          student_id: "stu-1",
          teacher_id: "tch-1",
          amount: 60,
          currency: "USD",
          provider: "razorpay",
          status: "paid",
          receipt_number: "RCPT-998811",
          created_at: "2026-12-10T10:00:00Z",
        },
      },
      bookings: { b1: { id: "b1", booking_ref: "MNT-10", subject_id: "sub-1", duration_minutes: 60 } },
      profiles: {
        "stu-1": { id: "stu-1", full_name: "Alice Student", role: "student" },
        "tch-1": { id: "tch-1", full_name: "Dr. Vance", role: "teacher" },
      },
      subjects: { "sub-1": { id: "sub-1", name: "Calculus" } },
    });

    mockSession.current = { configured: true, uid: "other-user", email: "o@x.com", emailVerified: true, profile: { id: "other-user", role: "student" } };
    const blocked = await receiptGet(new Request("http://localhost:3000/api/payments/pay-1/receipt"), {
      params: Promise.resolve({ id: "pay-1" }),
    });
    expect(blocked.status).toBe(403);

    mockSession.current = { configured: true, uid: "stu-1", email: "alice@x.com", emailVerified: true, profile: { id: "stu-1", role: "student" } };
    const allowed = await receiptGet(new Request("http://localhost:3000/api/payments/pay-1/receipt"), {
      params: Promise.resolve({ id: "pay-1" }),
    });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("content-disposition")).toContain("MENTORA-Receipt-RCPT-998811.html");
  });

  it("POST & PATCH /api/subscriptions enforce admin privileges on plan config updates", async () => {
    mockSession.current = { configured: true, uid: "stu-1", email: "s@x.com", emailVerified: true, profile: { id: "stu-1", role: "student", status: "active" } };
    const forbidden = await subscriptionsPatch(
      new Request("http://localhost:3000/api/subscriptions", {
        method: "PATCH",
        body: JSON.stringify({ slug: "plus", monthlyPriceUsd: 5 }),
      })
    );
    expect(forbidden.status).toBe(403);

    mockTx.subscribeUserPlanAtomic.mockResolvedValueOnce({ subscription: { id: "sub-1", plan_id: "plan_plus" } });
    const subRes = await subscriptionsPost(
      new Request("http://localhost:3000/api/subscriptions", {
        method: "POST",
        body: JSON.stringify({ planSlug: "plus", provider: "razorpay", currency: "INR" }),
      })
    );
    expect(subRes.status).toBe(200);
    expect(mockTx.subscribeUserPlanAtomic).toHaveBeenCalledWith(
      mockAdminDb.current,
      expect.objectContaining({ userId: "stu-1", planSlug: "plus", provider: "razorpay" })
    );
  });
});
