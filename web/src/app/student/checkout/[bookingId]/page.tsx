import React from "react";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  getActiveSubscriptionForUser,
  getDocById,
  hydrateBookings,
} from "@/lib/firebase/serverStore";
import { StudentCheckoutClient } from "./StudentCheckoutClient";
import type { Booking, Payment } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentCheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ bookingId: string }>;
  searchParams: Promise<{ stripe_session?: string }>;
}) {
  const { bookingId } = await params;
  const query = await searchParams;
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) notFound();

  const [rawBooking, payData, activeSub] = await Promise.all([
    getDocById<Booking>(db, COLLECTIONS.BOOKINGS, bookingId),
    getDocById<Payment>(db, COLLECTIONS.PAYMENTS, `pay_${bookingId}`),
    getActiveSubscriptionForUser(db, profile.id),
  ]);

  if (!rawBooking) notFound();
  const [booking] = await hydrateBookings(db, [rawBooking]);
  const discountPercent = Number(activeSub?.subscription_plans?.discount_percent ?? 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Secure Checkout</h1>
        <p className="text-sm text-slate-500">
          Complete payment safely with server-verified Razorpay (INR/UPI) or Stripe checkout.
        </p>
      </div>
      <StudentCheckoutClient
        booking={booking}
        initialPayment={payData}
        studentName={profile.full_name || profile.email}
        studentEmail={profile.email}
        discountPercent={discountPercent}
        stripeSessionParam={query.stripe_session ?? null}
      />
    </div>
  );
}
