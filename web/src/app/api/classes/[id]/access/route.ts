import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { getFirebaseConfig } from "@/lib/env";
import { verifyClassroomAccessToken } from "@/lib/firebase/classroomAccess";
import type { Booking, OnlineClass } from "@/types/database";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  let userId = session.uid || "";
  let role = session.profile?.role;
  let displayName = session.profile?.full_name || session.profile?.email || "";
  let cls: OnlineClass | null = null;
  let bookingRef = "";

  if (!userId || !role || !session.profile) {
    const tokenUserId = request.headers.get("x-classroom-user") || "";
    const token = request.headers.get("x-classroom-token") || "";
    const verified = tokenUserId && token
      ? await verifyClassroomAccessToken(db, id, tokenUserId, token)
      : null;
    if (!verified) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    userId = verified.uid;
    role = verified.role;
    displayName = verified.displayName;
    cls = verified.class as OnlineClass;
    bookingRef = verified.bookingRef;
  } else {
    if (session.profile.status !== "active") {
      return NextResponse.json({ error: "Your account is not active." }, { status: 403 });
    }
    const classSnap = await db.collection(COLLECTIONS.CLASSES).doc(id).get();
    if (!classSnap.exists) {
      return NextResponse.json({ error: "Classroom not found" }, { status: 404 });
    }
    cls = { id: classSnap.id, ...classSnap.data() } as OnlineClass;
  }

  if (!cls) return NextResponse.json({ error: "Classroom not found" }, { status: 404 });

  const isParticipant =
    cls.student_id === userId ||
    cls.teacher_id === userId ||
    role === "admin";
  if (!isParticipant) {
    return NextResponse.json(
      { error: "Forbidden: only authorized session participants may join this classroom" },
      { status: 403 }
    );
  }

  let booking: Booking | null = null;
  if (!bookingRef) {
    const bookingSnap = await db.collection(COLLECTIONS.BOOKINGS).doc(cls.booking_id).get();
    booking = bookingSnap.exists ? (bookingSnap.data() as Booking) : null;
    bookingRef = booking?.booking_ref || "";
  }

  if (cls.status === "cancelled" || booking?.status === "cancelled" || booking?.status === "rejected") {
    return NextResponse.json(
      { error: "Classroom access revoked because this booking was cancelled or declined" },
      { status: 409 }
    );
  }

  const waitingForTeacher = role === "student" && cls.status === "scheduled";

  const secret =
    process.env.CLASSROOM_ACCESS_SECRET ||
    process.env.FIREBASE_PRIVATE_KEY?.slice(0, 48) ||
    "mentora-classroom-signing-key";

  const issuedAt = Date.now();
  const payload = `${cls.id}:${cls.booking_id}:${userId}:${issuedAt}`;
  const signature = crypto.createHmac("sha256", secret).update(payload).digest("hex").slice(0, 24);
  const accessToken = `${issuedAt}.${signature}`;

  const cfg = getFirebaseConfig();
  return NextResponse.json({
    ok: true,
    classId: cls.id,
    bookingId: cls.booking_id,
    bookingRef,
    roomCode: cls.room_code,
    jitsiDomain: cfg.jitsiDomain,
    meetingUrl: `https://${cfg.jitsiDomain}/${cls.room_code}`,
    participantRole: role,
    displayName,
    classStatus: cls.status,
    actualStart: cls.actual_start || null,
    waitingForTeacher,
    accessToken,
    activeParticipants: Array.isArray((cls as OnlineClass & { active_participants?: unknown }).active_participants)
      ? (cls as OnlineClass & { active_participants: unknown[] }).active_participants
      : [],
    roomChat: Array.isArray((cls as OnlineClass & { room_chat?: unknown }).room_chat)
      ? (cls as OnlineClass & { room_chat: unknown[] }).room_chat.slice(-100)
      : [],
  });
}
