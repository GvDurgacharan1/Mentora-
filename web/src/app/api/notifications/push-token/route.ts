import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";

export async function POST(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  try {
    const { token, platform = "web", deviceName = "" } = await request.json();
    if (!token || typeof token !== "string") {
      return NextResponse.json({ error: "Device push token is required" }, { status: 400 });
    }
    const safePlatform = ["web", "android", "ios", "expo"].includes(platform) ? platform : "web";
    const cleanToken = token.trim();
    const docId = `${session.uid}_${Buffer.from(cleanToken).toString("base64url").slice(0, 48)}`;
    const now = new Date().toISOString();

    const payload = {
      id: docId,
      user_id: session.uid,
      platform: safePlatform,
      token: cleanToken,
      device_name: String(deviceName).slice(0, 120),
      is_active: true,
      updated_at: now,
    };

    await db.collection(COLLECTIONS.PUSH_TOKENS).doc(docId).set(payload, { merge: true });
    return NextResponse.json({ ok: true, pushToken: payload });
  } catch {
    return NextResponse.json({ error: "Invalid push token payload" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  try {
    const { token } = await request.json();
    const snap = await db
      .collection(COLLECTIONS.PUSH_TOKENS)
      .where("user_id", "==", session.uid)
      .get();

    const now = new Date().toISOString();
    await Promise.all(snap.docs
      .filter((d) => d.data().token === String(token))
      .map((d) => d.ref.update({ is_active: false, updated_at: now })));
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
