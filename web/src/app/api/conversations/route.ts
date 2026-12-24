import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { buildConversationId } from "@/lib/firebase/transactions";
import { hydrateConversations } from "@/lib/firebase/serverStore";
import type { Conversation } from "@/types/database";

function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

export async function GET(request: Request) {
  const session = await getVerifiedServerSession(request);
  if (!session.uid || !session.profile || session.profile.id !== session.uid || session.profile.status === "suspended") {
    return jsonNoStore({ error: "Authentication required" }, 401);
  }

  const db = getAdminDb();
  if (!db) return jsonNoStore({ error: "Chat is unavailable" }, 503);
  try {
    const participantFields = session.profile.role === "admin" ? ["student_id", "teacher_id"] : [session.profile.role === "student" ? "student_id" : "teacher_id"];
    const snapshots = await Promise.all(participantFields.map((field) => db.collection(COLLECTIONS.CONVERSATIONS)
      .where(field, "==", session.uid)
      .get()));
    const conversations = snapshots.flatMap((snapshot) => snapshot.docs)
      .filter((item, index, all) => all.findIndex((candidate) => candidate.id === item.id) === index)
      .map((item) => ({ id: item.id, ...item.data() }) as Conversation)
      .sort((a, b) => String(b.last_message_at || "").localeCompare(String(a.last_message_at || "")))
      .slice(0, 100);
    return jsonNoStore({ ok: true, conversations: await hydrateConversations(db, conversations) });
  } catch (error) {
    console.error("[conversations] list failed:", error);
    return jsonNoStore({ error: "Could not refresh conversations" }, 500);
  }
}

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

    let bookingStatus: string | null = null;
    const normalizedBookingId = bookingId ? String(bookingId) : null;
    if (normalizedBookingId) {
      const bookingSnap = await db.collection(COLLECTIONS.BOOKINGS).doc(normalizedBookingId).get();
      if (!bookingSnap.exists) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
      const booking = bookingSnap.data()!;
      if (booking.student_id !== sId || booking.teacher_id !== tId) {
        return NextResponse.json({ error: "Booking participants do not match this conversation" }, { status: 403 });
      }
      bookingStatus = String(booking.status || "");
    }

    const convId = buildConversationId(sId, tId, normalizedBookingId);
    const now = new Date().toISOString();

    const convRef = db.collection(COLLECTIONS.CONVERSATIONS).doc(convId);
    const snap = await convRef.get();

    if (!snap.exists) {
      await convRef.set({
        id: convId,
        student_id: sId,
        teacher_id: tId,
        booking_id: normalizedBookingId,
        chat_locked: ["completed", "cancelled", "rejected", "no_show"].includes(bookingStatus || ""),
        ...(bookingStatus === "completed" ? { chat_lock_reason: "This class is complete. Book another class with this teacher to open a new chat." } : {}),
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
