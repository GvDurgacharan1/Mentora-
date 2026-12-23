import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { buildConversationId } from "@/lib/firebase/transactions";

/**
 * Creates or retrieves a deterministic 1-to-1 conversation and initializes
 * explicit `conversation_participants` membership docs for security rules enforcement.
 */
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
    const { studentId, teacherId, bookingId = null } = await request.json();
    const sId = String(studentId || (session.profile.role === "student" ? session.uid : ""));
    const tId = String(teacherId || (session.profile.role === "teacher" ? session.uid : ""));

    if (!sId || !tId || sId === tId) {
      return NextResponse.json({ error: "Valid studentId and teacherId required" }, { status: 400 });
    }

    if (session.profile.role !== "admin" && session.uid !== sId && session.uid !== tId) {
      return NextResponse.json({ error: "Forbidden conversation participant" }, { status: 403 });
    }

    const convId = buildConversationId(sId, tId);
    const now = new Date().toISOString();

    const convRef = db.collection(COLLECTIONS.CONVERSATIONS).doc(convId);
    const snap = await convRef.get();

    if (!snap.exists) {
      await convRef.set({
        id: convId,
        student_id: sId,
        teacher_id: tId,
        booking_id: bookingId,
        last_message_at: now,
        last_message_preview: "Conversation started",
        created_at: now,
        updated_at: now,
      });
    }

    for (const [uid, role] of [
      [sId, "student"],
      [tId, "teacher"],
    ] as const) {
      await db
        .collection(COLLECTIONS.CONVERSATION_PARTICIPANTS)
        .doc(`${convId}_${uid}`)
        .set(
          {
            id: `${convId}_${uid}`,
            conversation_id: convId,
            user_id: uid,
            role,
            joined_at: now,
          },
          { merge: true }
        );
    }

    const updated = await convRef.get();
    return NextResponse.json({ ok: true, conversation: { id: updated.id, ...updated.data() } });
  } catch {
    return NextResponse.json({ error: "Invalid conversation payload" }, { status: 400 });
  }
}
