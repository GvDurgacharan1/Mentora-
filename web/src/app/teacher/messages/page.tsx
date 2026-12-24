import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateConversations, listCollection } from "@/lib/firebase/serverStore";
import { ChatWorkspace } from "@/components/workspace/ChatWorkspace";
import type { Conversation, Message } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherMessagesPage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const rawConvs = await listCollection<Conversation>(db, COLLECTIONS.CONVERSATIONS, {
    filters: [{ field: "teacher_id", op: "==", value: profile.id }],
    sortField: "last_message_at",
    sortDir: "desc",
  });

  const conversations = await hydrateConversations(db, rawConvs);
  const initialUnread: Record<string, number> = {};

  if (conversations.length > 0) {
    const convIds = conversations.map((c) => c.id).slice(0, 30);
    const unreadSnap = await db
      .collection(COLLECTIONS.MESSAGES)
      .where("conversation_id", "in", convIds)
      .where("is_read", "==", false)
      .get();
    unreadSnap.docs.forEach((d) => {
      const m = d.data() as Message;
      if (m.sender_id !== profile.id) {
        initialUnread[m.conversation_id] = (initialUnread[m.conversation_id] ?? 0) + 1;
      }
    });
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold">Student Messages</h1>
        <p className="text-sm text-slate-500">
          Real-time student threads with read receipts, typing presence, images, and document sharing.
        </p>
      </div>
      <ChatWorkspace
        userId={profile.id}
        userRole={profile.role}
        timeZone={profile.timezone}
        initialConversations={conversations}
        initialUnreadCounts={initialUnread}
      />
    </div>
  );
}
