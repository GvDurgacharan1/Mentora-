import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { verifyClassroomAccessToken } from "@/lib/firebase/classroomAccess";
import type { OnlineClass } from "@/types/database";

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

  let userId = session.uid;
  let role = session.profile?.role;
  if (!userId || !role) {
    userId = request.headers.get("x-classroom-user") || "";
    const token = request.headers.get("x-classroom-token") || "";
    const verified = userId && token ? await verifyClassroomAccessToken(db, id, userId, token) : null;
    if (!verified) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    role = verified.role;
  }

  const classRef = db.collection(COLLECTIONS.CLASSES).doc(id);
  const snap = await classRef.get();
  if (!snap.exists) {
    return NextResponse.json({ error: "Classroom not found" }, { status: 404 });
  }
  const cls = snap.data() as OnlineClass;
  if (cls.teacher_id !== userId && role !== "admin") {
    return NextResponse.json({ error: "Only the assigned teacher can start the live class." }, { status: 403 });
  }

  if (!["scheduled", "live"].includes(cls.status)) {
    return NextResponse.json({ error: "This class cannot be started in its current state." }, { status: 409 });
  }

  const now = new Date().toISOString();
  const classQuery = cls.group_session_id
    ? db.collection(COLLECTIONS.CLASSES).where("group_session_id", "==", cls.group_session_id)
    : db.collection(COLLECTIONS.CLASSES).where("booking_id", "==", cls.booking_id);
  const groupSnap = await classQuery.get();
  const sessions = groupSnap.docs.filter((doc) => {
    const item = doc.data();
    return item.teacher_id === cls.teacher_id && ["scheduled", "live"].includes(item.status);
  });
  const batch = db.batch();
  const newlyLive: Array<{ id: string; studentId: string; title: string }> = [];
  for (const sessionDoc of sessions) {
    const item = sessionDoc.data();
    if (item.status !== "live") {
      batch.update(sessionDoc.ref, {
        status: "live",
        actual_start: item.actual_start || now,
        updated_at: now,
      });
      newlyLive.push({ id: sessionDoc.id, studentId: item.student_id, title: item.title || cls.title });
    }
  }
  for (const student of newlyLive) {
    const notifRef = db.collection(COLLECTIONS.NOTIFICATIONS).doc();
    batch.set(notifRef, {
      id: notifRef.id,
      user_id: student.studentId,
      title: `Live Class Started: ${student.title}`,
      body: "Your teacher is inside the classroom now. Tap to join the live video room.",
      type: "class",
      action_url: `/student/classes/${student.id}`,
      is_read: false,
      created_at: now,
    });
  }
  await batch.commit();

  const updated = await classRef.get();
  return NextResponse.json({
    ok: true,
    class: { id: updated.id, ...updated.data() },
    studentsNotified: newlyLive.length,
    groupSize: sessions.length,
  });
}
