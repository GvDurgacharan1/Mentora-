import crypto from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { OnlineClass, UserRole } from "@/types/database";

export async function verifyClassroomAccessToken(
  db: Firestore,
  classId: string,
  userId: string,
  token: string
) {
  const [classSnap, profileSnap] = await Promise.all([
    db.collection(COLLECTIONS.CLASSES).doc(classId).get(),
    db.collection(COLLECTIONS.PROFILES).doc(userId).get(),
  ]);
  if (!classSnap.exists || !profileSnap.exists) return null;

  const cls = classSnap.data()!;
  const profile = profileSnap.data()!;
  const [issuedAtText, signature] = token.split(".");
  const issuedAt = Number(issuedAtText);
  if (!Number.isFinite(issuedAt) || !signature || Date.now() - issuedAt > 8 * 60 * 60 * 1000 || issuedAt > Date.now() + 60_000) {
    return null;
  }

  const secret =
    process.env.CLASSROOM_ACCESS_SECRET ||
    process.env.FIREBASE_PRIVATE_KEY?.slice(0, 48) ||
    "mentora-classroom-signing-key";
  const payload = `${classId}:${cls.booking_id}:${userId}:${issuedAt}`;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("hex").slice(0, 24);
  const expectedBytes = Buffer.from(expected);
  const signatureBytes = Buffer.from(signature);
  if (expectedBytes.length !== signatureBytes.length || !crypto.timingSafeEqual(expectedBytes, signatureBytes)) return null;

  const isParticipant = cls.student_id === userId || cls.teacher_id === userId || profile.role === "admin";
  if (!isParticipant || profile.status !== "active") return null;
  if (cls.status === "cancelled") return null;
  // A student may open a scheduled room and wait for the teacher. The room UI
  // keeps video disabled until the teacher starts the session.
  if (profile.role === "student" && !["scheduled", "live", "ended"].includes(String(cls.status))) return null;

  const bookingSnap = await db.collection(COLLECTIONS.BOOKINGS).doc(cls.booking_id).get();
  if (bookingSnap.exists && ["cancelled", "rejected"].includes(String(bookingSnap.data()?.status))) return null;

  return {
    uid: userId,
    role: String(profile.role) as UserRole,
    displayName: String(profile.full_name || profile.email || "Mentora User"),
    bookingRef: String(bookingSnap.data()?.booking_ref || ""),
    class: { id: classSnap.id, ...cls } as OnlineClass,
  };
}
