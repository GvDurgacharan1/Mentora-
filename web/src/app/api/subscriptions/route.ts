import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { getActiveSubscriptionForUser, listCollection } from "@/lib/firebase/serverStore";
import { subscribeUserPlanAtomic } from "@/lib/firebase/transactions";
import { getRazorpayVerificationSecret, verifyRazorpayPaymentSignature } from "@/lib/payments/providers";
import type { SubscriptionPlan } from "@/types/database";

export async function GET(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  const plans = await listCollection<SubscriptionPlan>(db, COLLECTIONS.SUBSCRIPTION_PLANS, {
    filters: [{ field: "is_active", op: "==", value: true }],
    sortField: "monthly_price_usd",
    sortDir: "asc",
  });

  const activeSubscription = session.uid
    ? await getActiveSubscriptionForUser(db, session.uid)
    : null;

  return NextResponse.json({ plans, activeSubscription });
}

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
      planSlug,
      provider = "razorpay",
      currency = "INR",
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    } = await request.json();

    if (!["free", "plus", "premium"].includes(planSlug)) {
      return NextResponse.json({ error: "Invalid subscription plan" }, { status: 400 });
    }

    if (planSlug !== "free" && provider === "razorpay" && razorpaySignature) {
      const valid = verifyRazorpayPaymentSignature(
        String(razorpayOrderId),
        String(razorpayPaymentId),
        String(razorpaySignature),
        getRazorpayVerificationSecret()
      );
      if (!valid) {
        return NextResponse.json({ error: "Invalid Razorpay subscription signature" }, { status: 400 });
      }
    }

    const result = await subscribeUserPlanAtomic(db, {
      userId: session.uid,
      planSlug,
      provider,
      providerSubscriptionId: razorpayPaymentId || null,
      currency,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid subscription payload" },
      { status: 400 }
    );
  }
}

export async function PATCH(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid || !session.profile || session.profile.role !== "admin" || session.profile.status !== "active") {
    return NextResponse.json({ error: "Forbidden: administrator required" }, { status: 403 });
  }

  try {
    const { slug, monthlyPriceUsd, monthlyPriceInr, discountPercent, priorityBooking, benefits, description } =
      await request.json();

    if (!["free", "plus", "premium"].includes(slug)) {
      return NextResponse.json({ error: "Valid plan slug ('free' | 'plus' | 'premium') required" }, { status: 400 });
    }

    const planSnap = await db
      .collection(COLLECTIONS.SUBSCRIPTION_PLANS)
      .where("slug", "==", slug)
      .limit(1)
      .get();

    const docRef = planSnap.empty
      ? db.collection(COLLECTIONS.SUBSCRIPTION_PLANS).doc(`plan_${slug}`)
      : planSnap.docs[0].ref;

    const now = new Date().toISOString();
    const payload = {
      id: docRef.id,
      slug,
      name: slug === "free" ? "Free" : slug === "plus" ? "Mentora Plus" : "Mentora Premium",
      monthly_price_usd: Number(monthlyPriceUsd),
      monthly_price_inr: Number(monthlyPriceInr),
      discount_percent: Number(discountPercent),
      priority_booking: Boolean(priorityBooking),
      benefits: Array.isArray(benefits) ? benefits : [],
      description: String(description || ""),
      is_active: true,
      updated_at: now,
    };

    await docRef.set(payload, { merge: true });

    const auditRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
    await auditRef.set({
      id: auditRef.id,
      actor_id: session.uid,
      actor_role: "admin",
      action: "subscription_plan.updated",
      entity_type: "subscription_plans",
      entity_id: slug,
      new_data: payload,
      created_at: now,
    });

    return NextResponse.json({ ok: true, plan: payload });
  } catch {
    return NextResponse.json({ error: "Invalid subscription update payload" }, { status: 400 });
  }
}
