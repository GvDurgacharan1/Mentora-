import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { verifyClassroomAccessToken } from "@/lib/firebase/classroomAccess";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });

  const session = await getVerifiedServerSession(request);

  const classSnap = await db.collection(COLLECTIONS.CLASSES).doc(id).get();
  if (!classSnap.exists) return NextResponse.json({ error: "Classroom not found" }, { status: 404 });
  const cls = classSnap.data()!;
  let userId = session.uid || "";
  let role = session.profile?.role;
  let displayName = session.profile?.full_name || session.profile?.email || "";
  if (!userId || !role) {
    userId = request.headers.get("x-classroom-user") || "";
    const token = request.headers.get("x-classroom-token") || "";
    const verified = userId && token ? await verifyClassroomAccessToken(db, id, userId, token) : null;
    if (!verified) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    role = verified.role;
    displayName = verified.displayName;
  }
  if (!userId || !role) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (cls.teacher_id !== userId && cls.student_id !== userId && role !== "admin") {
    return NextResponse.json({ error: "You are not a class participant." }, { status: 403 });
  }

  let joined = false;
  try {
    joined = (await request.json()).joined === true;
  } catch {
    return NextResponse.json({ error: "Presence state is required." }, { status: 400 });
  }
  if (joined && role === "student" && cls.status !== "live") {
    return NextResponse.json({ error: "Wait for your teacher to start the class." }, { status: 409 });
  }
  const participant = {
    id: userId,
    name: displayName,
    role,
  };
  const peers = cls.group_session_id
    ? await db.collection(COLLECTIONS.CLASSES).where("group_session_id", "==", cls.group_session_id).get()
    : await db.collection(COLLECTIONS.CLASSES).where("booking_id", "==", cls.booking_id).get();
  const batch = db.batch();
  const now = new Date().toISOString();
  for (const peer of peers.docs) {
    const peerData = peer.data();
    if (peerData.teacher_id !== cls.teacher_id) continue;
    const current = peerData.participant_sessions?.[userId] || { total_seconds: 0 };
    const elapsed = current.joined_at
      ? Math.max(0, Math.floor((Date.parse(now) - Date.parse(current.joined_at)) / 1000))
      : 0;
    const nextSession = joined
      ? { ...current, joined_at: current.joined_at || now, left_at: null }
      : {
          total_seconds: Number(current.total_seconds || 0) + elapsed,
          joined_at: null,
          left_at: current.joined_at ? now : current.left_at || null,
        };
    batch.update(peer.ref, {
      active_participants: joined
        ? FieldValue.arrayUnion(participant)
        : FieldValue.arrayRemove(participant),
      [`participant_sessions.${userId}`]: nextSession,
    });
  }
  await batch.commit();
  return NextResponse.json({ ok: true });
}
