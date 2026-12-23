import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });

  const session = await getVerifiedServerSession(request);
  if (!session.uid || !session.profile) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const classSnap = await db.collection(COLLECTIONS.CLASSES).doc(id).get();
  if (!classSnap.exists) return NextResponse.json({ error: "Classroom not found" }, { status: 404 });
  const cls = classSnap.data()!;
  const role = session.profile.role;
  const isParticipant = cls.teacher_id === session.uid || cls.student_id === session.uid || role === "admin";
  if (!isParticipant) return NextResponse.json({ error: "You are not a class participant." }, { status: 403 });
  if (cls.status === "ended" || cls.status === "cancelled") {
    return NextResponse.json({ error: "Chat is closed for this class." }, { status: 409 });
  }
  if (role === "student" && cls.status !== "live") {
    return NextResponse.json({ error: "Chat will open when the teacher starts class." }, { status: 409 });
  }

  let payload: { text?: unknown };
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "A message is required." }, { status: 400 });
  }
  const text = String(payload.text || "").trim().slice(0, 2000);
  if (!text) return NextResponse.json({ error: "A message is required." }, { status: 400 });

  const message = {
    id: db.collection("class_messages").doc().id,
    senderName: session.profile.full_name || session.profile.email,
    role,
    senderId: session.uid,
    text,
    sentAt: new Date().toISOString(),
  };
  const peers = cls.group_session_id
    ? await db.collection(COLLECTIONS.CLASSES).where("group_session_id", "==", cls.group_session_id).get()
    : await db.collection(COLLECTIONS.CLASSES).where("booking_id", "==", cls.booking_id).get();
  const batch = db.batch();
  for (const peer of peers.docs) {
    const peerData = peer.data();
    if (peerData.teacher_id === cls.teacher_id && !["ended", "cancelled"].includes(peerData.status)) {
      batch.update(peer.ref, { room_chat: FieldValue.arrayUnion(message) });
    }
  }
  await batch.commit();
  return NextResponse.json({ ok: true, message });
}
