import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import type { Message } from "@/types/database";

export const runtime = "nodejs";

function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

async function getConversation(request: Request, id: string) {
  const session = await getVerifiedServerSession(request);
  if (!session.uid || !session.profile || session.profile.id !== session.uid || session.profile.status === "suspended") {
    return { response: jsonNoStore({ error: "Authentication required" }, 401) } as const;
  }
  const db = getAdminDb();
  if (!db) return { response: jsonNoStore({ error: "Chat is unavailable" }, 503) } as const;
  const conversationRef = db.collection(COLLECTIONS.CONVERSATIONS).doc(id);
  const snapshot = await conversationRef.get();
  if (!snapshot.exists) return { response: jsonNoStore({ error: "Conversation not found" }, 404) } as const;
  const conversation = snapshot.data()!;
  if (session.profile.role !== "admin" && conversation.student_id !== session.uid && conversation.teacher_id !== session.uid) {
    return { response: jsonNoStore({ error: "You are not a participant in this conversation" }, 403) } as const;
  }
  return { db, uid: session.uid, senderRole: session.profile.role, conversationRef, conversation } as const;
}

async function getChatLock(access: Exclude<Awaited<ReturnType<typeof getConversation>>, { response: Response }>) {
  if (typeof access.conversation.chat_locked === "boolean") {
    return { locked: access.conversation.chat_locked, reason: String(access.conversation.chat_lock_reason || "") };
  }
  const bookingId = String(access.conversation.booking_id || "");
  if (!bookingId) return { locked: false, reason: "" };
  const booking = await access.db.collection(COLLECTIONS.BOOKINGS).doc(bookingId).get();
  const status = String(booking.data()?.status || "");
  const locked = ["completed", "cancelled", "rejected", "no_show"].includes(status);
  if (locked) {
    const reason = status === "completed"
      ? "This class is complete. Book another class with this teacher to open a new chat."
      : "This booking is closed. Book another class with this teacher to open a new chat.";
    await access.conversationRef.update({ chat_locked: true, chat_lock_reason: reason, updated_at: new Date().toISOString() });
    return { locked: true, reason };
  }
  return { locked: false, reason: "" };
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const access = await getConversation(request, id);
    if ("response" in access) return access.response;
    const lock = await getChatLock(access);

    const snapshot = await access.db.collection(COLLECTIONS.MESSAGES)
      .where("conversation_id", "==", id)
      .get();
    const messages = snapshot.docs
      .map((item) => {
        const data = item.data() as Message;
        const senderRole = data.sender_role || (data.sender_id === access.conversation.teacher_id
          ? "teacher"
          : data.sender_id === access.conversation.student_id ? "student" : "admin");
        return { ...data, id: item.id, sender_role: senderRole } as Message;
      })
      .sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")))
      .slice(-250);
    const unread = messages.filter((message) => message.sender_id !== access.uid && !message.is_read);
    const readAt = new Date().toISOString();
    for (let start = 0; start < unread.length; start += 400) {
      const batch = access.db.batch();
      unread.slice(start, start + 400).forEach((message) => {
        batch.update(access.db.collection(COLLECTIONS.MESSAGES).doc(message.id), { is_read: true, read_at: readAt });
      });
      await batch.commit();
    }

    const peerId = access.conversation.student_id === access.uid
      ? access.conversation.teacher_id
      : access.conversation.student_id;
    const presenceBy = (access.conversation.presence_by || {}) as Record<string, string>;
    const typingBy = (access.conversation.typing_by || {}) as Record<string, string | null>;
    const peerPresence = presenceBy[peerId] ? Date.parse(presenceBy[peerId]) : 0;
    const peerTyping = typingBy[peerId] ? Date.parse(typingBy[peerId] as string) : 0;
    const ownPresence = presenceBy[access.uid];
    if (!ownPresence || Date.now() - Date.parse(ownPresence) > 15_000) {
      await access.conversationRef.update({ [`presence_by.${access.uid}`]: new Date().toISOString() });
    }

    const unreadIds = new Set(unread.map((message) => message.id));
    return jsonNoStore({
      ok: true,
      messages: messages.map((message) => unreadIds.has(message.id)
        ? { ...message, is_read: true, read_at: readAt }
        : message),
      peerOnline: peerPresence > 0 && Date.now() - peerPresence < 45_000,
      peerTyping: peerTyping > 0 && Date.now() - peerTyping < 4_000,
      chatLocked: lock.locked,
      chatLockReason: lock.reason,
    });
  } catch (error) {
    console.error("[conversations] messages read failed:", error);
    return jsonNoStore({ error: "Could not load messages" }, 500);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const access = await getConversation(request, id);
    if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({}));
    const content = String(body.content || "").trim().slice(0, 4000);
    if (!content) return jsonNoStore({ error: "Write a message first" }, 400);

    const now = new Date().toISOString();
    const messageRef = access.db.collection(COLLECTIONS.MESSAGES).doc();
    const message: Message = {
      id: messageRef.id,
      conversation_id: id,
      sender_id: access.uid,
      sender_role: access.senderRole,
      content,
      message_type: "text",
      attachment_path: null,
      attachment_name: null,
      is_read: false,
      read_at: null,
      created_at: now,
    };
    const result = await access.db.runTransaction(async (transaction) => {
      const conversationSnapshot = await transaction.get(access.conversationRef);
      const conversation = conversationSnapshot.data() || {};
      const bookingId = typeof conversation.chat_locked === "boolean" ? "" : String(conversation.booking_id || "");
      const bookingSnapshot = bookingId
        ? await transaction.get(access.db.collection(COLLECTIONS.BOOKINGS).doc(bookingId))
        : null;
      const status = String(bookingSnapshot?.data()?.status || "");
      const locked = conversation.chat_locked === true || ["completed", "cancelled", "rejected", "no_show"].includes(status);
      if (locked) {
        const reason = String(conversation.chat_lock_reason || (status === "completed"
          ? "This class is complete. Book another class with this teacher to open a new chat."
          : "This conversation is closed."));
        return { locked: true, reason };
      }
      transaction.set(messageRef, message);
      transaction.update(access.conversationRef, {
        last_message_at: now,
        last_message_preview: content,
        updated_at: now,
        [`typing_by.${access.uid}`]: null,
        [`presence_by.${access.uid}`]: now,
      });
      return { locked: false, reason: "" };
    });
    if (result.locked) return jsonNoStore({ error: result.reason }, 403);
    return jsonNoStore({ ok: true, message });
  } catch (error) {
    console.error("[conversations] message send failed:", error);
    return jsonNoStore({ error: "Message could not be sent" }, 500);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const access = await getConversation(request, id);
    if ("response" in access) return access.response;
    const lock = await getChatLock(access);
    if (lock.locked) return jsonNoStore({ error: lock.reason }, 403);
    const body = await request.json().catch(() => ({}));
    const now = new Date().toISOString();
    await access.conversationRef.update({
      [`typing_by.${access.uid}`]: body.typing === true ? now : null,
      [`presence_by.${access.uid}`]: now,
    });
    return jsonNoStore({ ok: true });
  } catch (error) {
    console.error("[conversations] typing update failed:", error);
    return jsonNoStore({ error: "Presence could not be updated" }, 500);
  }
}
