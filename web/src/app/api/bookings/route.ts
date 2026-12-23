import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { createBookingAtomic, DomainTransactionError } from "@/lib/firebase/transactions";
import { invalidatePublicDiscoveryCatalog } from "@/lib/booking/catalogServer";

export async function POST(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid || !session.profile) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  if (session.profile.status === "suspended") {
    return NextResponse.json({ error: "Account is suspended" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { teacherId, subjectId, startAt, durationMinutes, studentNotes = "" } = body;
    let { endAt } = body;

    if (!endAt && startAt && durationMinutes) {
      const startMs = new Date(String(startAt)).getTime();
      const dur = Number(durationMinutes);
      if (Number.isFinite(startMs) && Number.isFinite(dur) && dur > 0) {
        endAt = new Date(startMs + dur * 60_000).toISOString();
      }
    }

    if (!teacherId || !subjectId || !startAt || !endAt) {
      return NextResponse.json(
        { error: "teacherId, subjectId, startAt, and endAt (or durationMinutes) are required" },
        { status: 400 }
      );
    }

    const booking = await createBookingAtomic(db, {
      studentId: session.uid,
      teacherId: String(teacherId),
      subjectId: String(subjectId),
      startAt: String(startAt),
      endAt: String(endAt),
      studentNotes: String(studentNotes || ""),
    });
    invalidatePublicDiscoveryCatalog(db);

    return NextResponse.json({ booking });
  } catch (err) {
    if (err instanceof DomainTransactionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid booking payload" },
      { status: 400 }
    );
  }
}
