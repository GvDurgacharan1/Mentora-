import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { completeClassAtomic, DomainTransactionError } from "@/lib/firebase/transactions";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid || !session.profile) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (!["teacher", "admin"].includes(session.profile.role)) {
    return NextResponse.json({ error: "Only the assigned teacher can end this class." }, { status: 403 });
  }

  try {
    const {
      sessionSummary = "",
      attendanceStatus = "present",
      attendanceNotes = "",
    } = await request.json();

    let teacherId = session.uid;
    if (session.profile.role === "admin") {
      const classSnap = await db.collection(COLLECTIONS.CLASSES).doc(id).get();
      if (!classSnap.exists) return NextResponse.json({ error: "Classroom not found." }, { status: 404 });
      teacherId = String(classSnap.data()?.teacher_id || "");
      if (!teacherId) return NextResponse.json({ error: "Classroom teacher could not be identified." }, { status: 409 });
    }

    const result = await completeClassAtomic(db, {
      classId: id,
      teacherId,
      sessionSummary: String(sessionSummary),
      attendanceStatus,
      attendanceNotes: String(attendanceNotes),
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof DomainTransactionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json({ error: "Failed to complete class session" }, { status: 400 });
  }
}
