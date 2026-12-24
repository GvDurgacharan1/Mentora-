import { NextResponse } from "next/server";
import { getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { COLLECTIONS, STORAGE_BUCKETS } from "@/lib/firebase/collections";
import { createPrivateStorageSignedUrl, getVerifiedServerSession } from "@/lib/firebase/session";
import type { Message } from "@/types/database";

export const runtime = "nodejs";
const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

async function getParticipant(request: Request, id: string) {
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

async function isChatLocked(access: Exclude<Awaited<ReturnType<typeof getParticipant>>, { response: Response }>) {
  if (typeof access.conversation.chat_locked === "boolean") return access.conversation.chat_locked;
  const bookingId = String(access.conversation.booking_id || "");
  if (!bookingId) return false;
  const booking = await access.db.collection(COLLECTIONS.BOOKINGS).doc(bookingId).get();
  const status = String(booking.data()?.status || "");
  if (!["completed", "cancelled", "rejected", "no_show"].includes(status)) return false;
  const reason = status === "completed"
    ? "This class is complete. Book another class with this teacher to open a new chat."
    : "This booking is closed. Book another class with this teacher to open a new chat.";
  await access.conversationRef.update({ chat_locked: true, chat_lock_reason: reason, updated_at: new Date().toISOString() });
  return true;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const access = await getParticipant(request, id);
    if ("response" in access) return access.response;
    if (await isChatLocked(access)) return jsonNoStore({ error: String(access.conversation.chat_lock_reason || "This conversation is closed.") }, 403);
    const storage = getAdminStorage();
    if (!storage) return jsonNoStore({ error: "Attachments are unavailable" }, 503);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonNoStore({ error: "Choose a file to attach" }, 400);
    if (file.size === 0 || file.size > MAX_ATTACHMENT_BYTES) {
      return jsonNoStore({ error: "Attachments must be between 1 byte and 15 MB" }, 413);
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "attachment";
    const objectPath = `${STORAGE_BUCKETS.CHAT_ATTACHMENTS_PREFIX}/${id}/${Date.now()}_${safeName}`;
    const bucketFile = storage.bucket().file(objectPath);
    await bucketFile.save(Buffer.from(await file.arrayBuffer()), {
      metadata: { contentType: file.type || "application/octet-stream" },
      resumable: false,
    });

    const isImage = file.type.startsWith("image/");
    const note = String(form.get("content") || "").trim().slice(0, 4000);
    const now = new Date().toISOString();
    const messageRef = access.db.collection(COLLECTIONS.MESSAGES).doc();
    const message: Message = {
      id: messageRef.id,
      conversation_id: id,
      sender_id: access.uid,
      sender_role: access.senderRole,
      content: note || `Shared ${isImage ? "image" : "file"}: ${safeName}`,
      message_type: isImage ? "image" : "file",
      attachment_path: objectPath,
      attachment_name: file.name || safeName,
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
      if (locked) return { locked: true, reason: String(conversation.chat_lock_reason || "This conversation is closed.") };
      transaction.set(messageRef, message);
      transaction.update(access.conversationRef, {
        last_message_at: now,
        last_message_preview: message.content,
        updated_at: now,
        [`presence_by.${access.uid}`]: now,
        [`typing_by.${access.uid}`]: null,
      });
      return { locked: false, reason: "" };
    });
    if (result.locked) {
      await bucketFile.delete({ ignoreNotFound: true }).catch(() => {});
      return jsonNoStore({ error: result.reason }, 403);
    }
    return jsonNoStore({ ok: true, message });
  } catch (error) {
    console.error("[conversations] attachment upload failed:", error);
    return jsonNoStore({ error: "Attachment could not be uploaded" }, 500);
  }
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const access = await getParticipant(request, id);
    if ("response" in access) return access.response;
    const objectPath = new URL(request.url).searchParams.get("path") || "";
    const prefix = `${STORAGE_BUCKETS.CHAT_ATTACHMENTS_PREFIX}/${id}/`;
    if (!objectPath.startsWith(prefix) || objectPath.includes("..")) {
      return jsonNoStore({ error: "Attachment not found" }, 404);
    }
    const signedUrl = await createPrivateStorageSignedUrl(objectPath, 900);
    if (!signedUrl) return jsonNoStore({ error: "Attachment is unavailable" }, 404);
    return NextResponse.redirect(signedUrl, { status: 307, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[conversations] attachment read failed:", error);
    return jsonNoStore({ error: "Attachment could not be opened" }, 500);
  }
}
