import { NextResponse } from "next/server";
import { requireActiveAdmin } from "@/lib/auth/adminApi";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { adminUpdateUserStatusAtomic, DomainTransactionError } from "@/lib/firebase/transactions";

export async function GET(request: Request) {
  const auth = await requireActiveAdmin(request);
  if (!auth.ok) return auth.response;

  const { db } = auth;
  const { searchParams } = new URL(request.url);
  const userId = (searchParams.get("userId") || "").trim();

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  const profileSnap = await db.collection(COLLECTIONS.PROFILES).doc(userId).get();
  if (!profileSnap.exists) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  const userProfile = { id: profileSnap.id, ...profileSnap.data() } as {
    id: string;
    role: string;
  };

  const [studentSnap, teacherSnap, studentBookings, teacherBookings, reportedBy, reportedAgainst] =
    await Promise.all([
      userProfile.role === "student"
        ? db.collection(COLLECTIONS.STUDENT_PROFILES).doc(userId).get()
        : Promise.resolve(null),
      userProfile.role === "teacher"
        ? db.collection(COLLECTIONS.TEACHER_PROFILES).doc(userId).get()
        : Promise.resolve(null),
      db.collection(COLLECTIONS.BOOKINGS).where("student_id", "==", userId).get(),
      db.collection(COLLECTIONS.BOOKINGS).where("teacher_id", "==", userId).get(),
      db.collection(COLLECTIONS.COMPLAINTS).where("reporter_id", "==", userId).get(),
      db.collection(COLLECTIONS.COMPLAINTS).where("reported_user_id", "==", userId).get(),
    ]);

  const relatedReports = [
    ...reportedBy.docs.map((d) => ({ id: d.id, ...d.data() })),
    ...reportedAgainst.docs.map((d) => ({ id: d.id, ...d.data() })),
  ].slice(0, 10);

  return NextResponse.json({
    profile: userProfile,
    studentProfile: studentSnap?.exists ? { id: studentSnap.id, ...studentSnap.data() } : null,
    teacherProfile: teacherSnap?.exists ? { id: teacherSnap.id, ...teacherSnap.data() } : null,
    bookingCount: studentBookings.size + teacherBookings.size,
    relatedReports,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireActiveAdmin(request);
  if (!auth.ok) return auth.response;

  const { db, adminAuth, adminProfile } = auth;

  try {
    const { userId, status, reason } = await request.json();
    if (!userId || !["active", "pending_verification", "suspended", "rejected"].includes(status)) {
      return NextResponse.json(
        { error: "userId and valid status ('active' | 'pending_verification' | 'suspended' | 'rejected') required" },
        { status: 400 }
      );
    }

    const updated = await adminUpdateUserStatusAtomic(db, adminAuth, {
      userId: String(userId),
      adminId: adminProfile.id,
      status,
      reason: typeof reason === "string" ? reason : "",
    });

    return NextResponse.json({ ok: true, user: updated });
  } catch (err) {
    if (err instanceof DomainTransactionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json({ error: "Invalid user status payload" }, { status: 400 });
  }
}
