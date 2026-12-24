import { NextResponse } from "next/server";
import { getAdminDb, getFirebaseAdminApp } from "@/lib/firebase/admin";
import { getMessaging } from "firebase-admin/messaging";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";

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
    const { recipientUserId, title, body, type = "system", actionUrl = null } = await request.json();
    const targetUserId = String(recipientUserId || session.uid);

    if (targetUserId !== session.uid && session.profile.role !== "admin") {
      const linkedConversations = await Promise.all([
        db.collection(COLLECTIONS.CONVERSATIONS).where("student_id", "==", session.uid).get(),
        db.collection(COLLECTIONS.CONVERSATIONS).where("teacher_id", "==", session.uid).get(),
      ]);
      const hasLinkedConversation = linkedConversations[0].docs.some((item) => item.data().teacher_id === targetUserId) ||
        linkedConversations[1].docs.some((item) => item.data().student_id === targetUserId);
      if (!hasLinkedConversation) {
        return NextResponse.json({ error: "Forbidden notification target" }, { status: 403 });
      }
    }

    const now = new Date().toISOString();
    const nRef = db.collection(COLLECTIONS.NOTIFICATIONS).doc();
    const notif = {
      id: nRef.id,
      user_id: targetUserId,
      title: String(title || "MENTORA Update"),
      body: String(body || ""),
      type,
      action_url: actionUrl,
      is_read: false,
      created_at: now,
    };
    await nRef.set(notif);

    const tokenSnap = await db
      .collection(COLLECTIONS.PUSH_TOKENS)
      .where("user_id", "==", targetUserId)
      .get();

    const tokens = tokenSnap.docs
      .map((d) => d.data() as { platform?: string; token?: string; is_active?: boolean })
      .filter((token): token is { platform?: string; token: string; is_active?: boolean } =>
        token.is_active === true && typeof token.token === "string" && token.token.length > 0
      );
    const isExpoToken = (token: string) => token.startsWith("ExponentPushToken[") || token.startsWith("ExpoPushToken[");
    const expoTokens = tokens.filter((t) => isExpoToken(t.token));
    const fcmTokens = tokens.filter((t) => !isExpoToken(t.token) && t.platform !== "web");

    let expoDispatched = 0;
    let fcmDispatched = 0;

    if (expoTokens.length > 0) {
      const res = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          expoTokens.map((t) => ({
            to: t.token,
            sound: "default",
            title: notif.title,
            body: notif.body,
            data: { type, actionUrl },
          }))
        ),
      }).catch(() => null);
      if (res?.ok) expoDispatched = expoTokens.length;
    }

    const app = getFirebaseAdminApp();
    if (app && fcmTokens.length > 0) {
      try {
        const res = await getMessaging(app).sendEachForMulticast({
          tokens: fcmTokens.map((t) => t.token),
          notification: { title: notif.title, body: notif.body },
          data: { type: String(type), action_url: String(actionUrl || "") },
        });
        fcmDispatched = res.successCount;
      } catch {
        fcmDispatched = 0;
      }
    }

    return NextResponse.json({ ok: true, notification: notif, expoDispatched, fcmDispatched });
  } catch {
    return NextResponse.json({ error: "Invalid notification payload" }, { status: 400 });
  }
}
