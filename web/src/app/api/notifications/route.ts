import { NextResponse } from "next/server";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";

function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

function getAuthenticatedUserId(profile: { id?: string; status?: string } | null, uid: string | null) {
  if (!profile || !uid || profile.id !== uid || profile.status === "suspended") return null;
  return uid;
}

export async function GET(request: Request) {
  const session = await getVerifiedServerSession(request);
  const userId = getAuthenticatedUserId(session.profile, session.uid);
  if (!userId) return jsonNoStore({ error: "Authentication required" }, 401);

  const db = getAdminDb();
  if (!db) return jsonNoStore({ error: "Notifications are unavailable" }, 503);

  try {
    // Filter on the single indexed owner field; sort the user's rows locally so this
    // endpoint does not depend on a composite index being deployed.
    const snapshot = await db.collection(COLLECTIONS.NOTIFICATIONS)
      .where("user_id", "==", userId)
      .get();
    const unreadCount = snapshot.docs.reduce(
      (total, item) => total + (item.data().is_read === true ? 0 : 1),
      0,
    );
    const unreadMessageCount = snapshot.docs.reduce(
      (total, item) => total + (item.data().is_read !== true && item.data().type === "message" ? 1 : 0),
      0,
    );
    const items: Array<Record<string, unknown> & { id: string }> = snapshot.docs
      .map((item) => ({ ...(item.data() as Record<string, unknown>), id: item.id }));
    items.sort((a, b) => String(b["created_at"] || "").localeCompare(String(a["created_at"] || "")));
    const recentItems = items
      .slice(0, 100);

    return jsonNoStore({ ok: true, items: recentItems, unreadCount, unreadMessageCount });
  } catch (error) {
    console.error("[notifications] list failed:", error);
    return jsonNoStore({ error: "Could not load notifications" }, 500);
  }
}

export async function POST(request: Request) {
  const session = await getVerifiedServerSession(request);
  const userId = getAuthenticatedUserId(session.profile, session.uid);
  if (!userId) return jsonNoStore({ error: "Authentication required" }, 401);

  const db = getAdminDb();
  if (!db) return jsonNoStore({ error: "Notifications are unavailable" }, 503);

  try {
    const body = await request.json();
    const action = String(body.action || "");
    const readAt = new Date().toISOString();

    if (action === "mark_read") {
      const id = String(body.id || "");
      if (!id) return jsonNoStore({ error: "Notification id is required" }, 400);
      const ref = db.collection(COLLECTIONS.NOTIFICATIONS).doc(id);
      const snapshot = await ref.get();
      if (!snapshot.exists || snapshot.data()?.user_id !== userId) {
        return jsonNoStore({ error: "Notification not found" }, 404);
      }
      await ref.update({ is_read: true, read_at: readAt });
      return jsonNoStore({ ok: true });
    }

    if (action === "mark_all_read") {
      const snapshot = await db.collection(COLLECTIONS.NOTIFICATIONS)
        .where("user_id", "==", userId)
        .get();
      const unread = snapshot.docs.filter((item) => item.data().is_read !== true);
      for (let start = 0; start < unread.length; start += 400) {
        const batch = db.batch();
        unread.slice(start, start + 400).forEach((item) => {
          batch.update(item.ref, { is_read: true, read_at: readAt });
        });
        await batch.commit();
      }
      return jsonNoStore({ ok: true, count: unread.length });
    }

    return jsonNoStore({ error: "Unsupported notification action" }, 400);
  } catch (error) {
    console.error("[notifications] update failed:", error);
    return jsonNoStore({ error: "Could not update notifications" }, 500);
  }
}
