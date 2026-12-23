import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { DomainTransactionError, submitReviewAtomic } from "@/lib/firebase/transactions";

export async function POST(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid || !session.profile) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  try {
    const { bookingId, rating, comment = "" } = await request.json();
    if (!bookingId || !rating) {
      return NextResponse.json({ error: "bookingId and rating are required" }, { status: 400 });
    }

    const review = await submitReviewAtomic(db, {
      bookingId: String(bookingId),
      studentId: session.uid,
      rating: Number(rating),
      comment: String(comment),
    });

    return NextResponse.json({ ok: true, review });
  } catch (err) {
    if (err instanceof DomainTransactionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json({ error: "Failed to submit review" }, { status: 400 });
  }
}
