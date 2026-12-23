"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarCheck,
  Check,
  CheckCheck,
  Download,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  Search,
  Send,
} from "lucide-react";
import {
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { getFirebaseDb, getFirebaseStorage } from "@/lib/firebase/client";
import { COLLECTIONS, STORAGE_BUCKETS } from "@/lib/firebase/collections";
import { EmptyState } from "@/components/EmptyState";
import type { Conversation, Message, UserRole } from "@/types/database";

export function ChatWorkspace({
  userId,
  userRole,
  initialConversations,
  initialUnreadCounts = {},
}: {
  userId: string;
  userRole: UserRole;
  initialConversations: Conversation[];
  initialUnreadCounts?: Record<string, number>;
}) {
  const [conversations, setConversations] = useState<Conversation[]>(initialConversations);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>(initialUnreadCounts);
  const [search, setSearch] = useState("");
  const [activeId, setActiveId] = useState<string>(initialConversations[0]?.id ?? "");
  const [messages, setMessages] = useState<Message[]>([]);
  const [signedImageUrls, setSignedImageUrls] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState("");
  const [peerTyping, setPeerTyping] = useState(false);
  const [peerOnline, setPeerOnline] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peerTypingHideRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<null>(null);

  const activeConv = conversations.find((c) => c.id === activeId);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => {
      const peer = userRole === "student" ? c.teacher : c.student;
      const hay = [
        peer?.full_name ?? "",
        peer?.email ?? "",
        c.last_message_preview ?? "",
        c.bookings?.booking_ref ?? "",
        c.bookings?.subjects?.name ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [conversations, search, userRole]);

  const resolveImagePreviews = useCallback(async (items: Message[]) => {
    const storage = getFirebaseStorage();
    if (!storage) return;
    const imagePaths = items
      .filter((m) => m.message_type === "image" && m.attachment_path)
      .map((m) => m.attachment_path!);
    if (imagePaths.length === 0) return;

    const entries: Array<[string, string]> = [];
    for (const path of imagePaths) {
      if (path.startsWith("http://") || path.startsWith("https://")) {
        entries.push([path, path]);
      } else {
        try {
          const normPath = path.startsWith(`${STORAGE_BUCKETS.CHAT_ATTACHMENTS_PREFIX}/`)
            ? path
            : `${STORAGE_BUCKETS.CHAT_ATTACHMENTS_PREFIX}/${path}`;
          const url = await getDownloadURL(ref(storage, normPath));
          entries.push([path, url]);
        } catch {
          // Ignore unavailable preview
        }
      }
    }
    if (entries.length > 0) {
      setSignedImageUrls((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    }
  }, []);

  // Global listener across user conversations for unread previews
  useEffect(() => {
    const db = getFirebaseDb();
    if (!db) return;
    const roleField = userRole === "student" ? "student_id" : "teacher_id";
    const convQ = query(collection(db, COLLECTIONS.CONVERSATIONS), where(roleField, "==", userId));

    const unsubscribeConvs = onSnapshot(convQ, (snapshot) => {
      const updatedMap = new Map(
        snapshot.docs.map((d) => [d.id, d.data() as Partial<Conversation>])
      );
      setConversations((prev) =>
        prev.map((c) => {
          const fresh = updatedMap.get(c.id);
          return fresh ? { ...c, ...fresh } : c;
        })
      );
    }, () => {
      setError("Live conversation updates are unavailable. Your loaded conversations are still visible.");
    });

    return () => {
      unsubscribeConvs();
    };
  }, [userId, userRole]);

  // Active thread Cloud Firestore real-time stream + read receipts + typing sync
  useEffect(() => {
    const db = getFirebaseDb();
    if (!db || !activeId) return;

    setPeerTyping(false);
    setPeerOnline(true);

    const markThreadRead = async (unreadList: Message[]) => {
      const unreadForeign = unreadList.filter((m) => m.sender_id !== userId && !m.is_read);
      if (unreadForeign.length === 0) {
        setUnreadCounts((prev) => ({ ...prev, [activeId]: 0 }));
        return;
      }
      const batch = writeBatch(db);
      const now = new Date().toISOString();
      unreadForeign.forEach((m) => {
        batch.update(doc(db, COLLECTIONS.MESSAGES, m.id), { is_read: true, read_at: now });
      });
      await batch.commit().catch(() => {});
      setUnreadCounts((prev) => ({ ...prev, [activeId]: 0 }));
    };

    const msgsQ = query(collection(db, COLLECTIONS.MESSAGES), where("conversation_id", "==", activeId));
    const unsubscribeMsgs = onSnapshot(msgsQ, (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }) as Message)
        .sort((a, b) => (a.created_at > b.created_at ? 1 : -1));
      setMessages(list);
      resolveImagePreviews(list);
      markThreadRead(list);
    }, () => {
      setMessages([]);
      setError("Messages are unavailable for this conversation. Check your sign-in and try again.");
    });

    const convDocRef = doc(db, COLLECTIONS.CONVERSATIONS, activeId);
    const unsubscribeConvDoc = onSnapshot(convDocRef, (snap) => {
      const data = snap.data() as { typing_by?: Record<string, string | null> } | undefined;
      if (data?.typing_by) {
        const peerTypingTs = Object.entries(data.typing_by).find(([k]) => k !== userId)?.[1];
        const isFresh = Boolean(peerTypingTs && Date.now() - Date.parse(peerTypingTs) < 4000);
        setPeerTyping(isFresh);
      }
    }, () => {
      setPeerTyping(false);
      setError("Live typing updates are unavailable for this conversation.");
    });

    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (peerTypingHideRef.current) clearTimeout(peerTypingHideRef.current);
      unsubscribeMsgs();
      unsubscribeConvDoc();
    };
  }, [activeId, resolveImagePreviews, userId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, peerTyping]);

  const broadcastTyping = async (isTyping: boolean) => {
    const db = getFirebaseDb();
    if (!db || !activeId) return;
    await updateDoc(doc(db, COLLECTIONS.CONVERSATIONS, activeId), {
      [`typing_by.${userId}`]: isTyping ? new Date().toISOString() : null,
    }).catch(() => {});
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    void broadcastTyping(val.trim().length > 0);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    if (val.trim().length > 0) {
      typingTimerRef.current = setTimeout(() => void broadcastTyping(false), 2400);
    }
  };

  const sendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !activeId) return;
    const db = getFirebaseDb();
    if (!db) return;

    void broadcastTyping(false);
    setSending(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const sent: Message = {
        id: msgId,
        conversation_id: activeId,
        sender_id: userId,
        content: draft.trim(),
        message_type: "text",
        attachment_path: null,
        attachment_name: null,
        is_read: false,
        read_at: null,
        created_at: now,
      };
      await setDoc(doc(db, COLLECTIONS.MESSAGES, msgId), sent);
      await updateDoc(doc(db, COLLECTIONS.CONVERSATIONS, activeId), {
        last_message_at: now,
        last_message_preview: sent.content,
        updated_at: now,
      }).catch(() => {});
      setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  const handleAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeId) return;
    const db = getFirebaseDb();
    const storage = getFirebaseStorage();
    if (!db || !storage) return;

    setUploading(true);
    setError(null);
    try {
      const objectPath = `${STORAGE_BUCKETS.CHAT_ATTACHMENTS_PREFIX}/${activeId}/${Date.now()}_${file.name.replace(/\s+/g, "_")}`;
      await uploadBytes(ref(storage, objectPath), file, {
        contentType: file.type || "application/octet-stream",
      });

      const isImg = file.type.startsWith("image/");
      const now = new Date().toISOString();
      const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const inserted: Message = {
        id: msgId,
        conversation_id: activeId,
        sender_id: userId,
        content: draft.trim() || `Shared ${isImg ? "image" : "document"}: ${file.name}`,
        message_type: isImg ? "image" : "file",
        attachment_path: objectPath,
        attachment_name: file.name,
        is_read: false,
        read_at: null,
        created_at: now,
      };
      await setDoc(doc(db, COLLECTIONS.MESSAGES, msgId), inserted);
      await updateDoc(doc(db, COLLECTIONS.CONVERSATIONS, activeId), {
        last_message_at: now,
        last_message_preview: inserted.content,
        updated_at: now,
      }).catch(() => {});
      resolveImagePreviews([inserted]);
      setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload attachment");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const downloadAttachment = async (path: string) => {
    if (path.startsWith("http://") || path.startsWith("https://")) {
      window.open(path, "_blank", "noopener,noreferrer");
      return;
    }
    const storage = getFirebaseStorage();
    if (!storage) return;
    const normPath = path.startsWith(`${STORAGE_BUCKETS.CHAT_ATTACHMENTS_PREFIX}/`)
      ? path
      : `${STORAGE_BUCKETS.CHAT_ATTACHMENTS_PREFIX}/${path}`;
    const url = await getDownloadURL(ref(storage, normPath));
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const totalUnread = Object.values(unreadCounts).reduce((s, n) => s + n, 0);

  if (conversations.length === 0) {
    return (
      <EmptyState
        icon={MessageSquare}
        title="No conversations yet"
        description="Booking-linked conversations are created automatically when a session is booked."
      />
    );
  }

  return (
    <div className="grid h-[76vh] overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-sm lg:grid-cols-3 dark:border-slate-800 dark:bg-slate-900">
      {/* Conversation Sidebar + Search */}
      <div className="flex flex-col border-b border-blue-100 lg:border-b-0 lg:border-r dark:border-slate-800">
        <div className="space-y-3 border-b border-blue-100 p-4 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-sm font-extrabold">Conversations ({conversations.length})</span>
            {totalUnread > 0 && (
              <span className="rounded-full bg-blue-700 px-2.5 py-0.5 text-[11px] font-bold text-white">
                {totalUnread} unread
              </span>
            )}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search people, booking ref, preview..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
          {filteredConversations.map((conv) => {
            const peer = userRole === "student" ? conv.teacher : conv.student;
            const selected = conv.id === activeId;
            const unread = unreadCounts[conv.id] ?? 0;

            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => setActiveId(conv.id)}
                className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition ${
                  selected
                    ? "bg-blue-50 dark:bg-blue-950/60"
                    : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-blue-700 to-purple-600 text-sm font-bold text-white">
                  {peer?.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={peer.avatar_url} alt={peer.full_name || "Peer"} className="h-full w-full object-cover" />
                  ) : (
                    (peer?.full_name || "U").charAt(0).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold">{peer?.full_name || peer?.email || "Participant"}</span>
                    <span className="shrink-0 text-[10px] text-slate-400">
                      {new Date(conv.last_message_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  {conv.bookings?.booking_ref && (
                    <div className="mt-0.5 inline-flex items-center gap-1 rounded bg-purple-50 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                      <CalendarCheck className="h-2.5 w-2.5" />
                      {conv.bookings.booking_ref}
                      {conv.bookings.subjects?.name ? ` • ${conv.bookings.subjects.name}` : ""}
                    </div>
                  )}
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {conv.last_message_preview || "Start chatting..."}
                    </span>
                    {unread > 0 && (
                      <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-blue-700 px-1.5 text-[10px] font-bold text-white">
                        {unread}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Thread */}
      <div className="flex flex-col lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 px-5 py-3 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold">
              <span>
                {(userRole === "student" ? activeConv?.teacher?.full_name : activeConv?.student?.full_name) || "Thread"}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  peerOnline
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${peerOnline ? "bg-emerald-500" : "bg-slate-400"}`} />
                {peerTyping ? "Typing..." : peerOnline ? "Online" : "Realtime synced"}
              </span>
            </div>
            {activeConv?.bookings?.booking_ref && (
              <div className="mt-0.5 text-[11px] text-slate-500">
                Booking {activeConv.bookings.booking_ref} • {activeConv.bookings.subjects?.name || "Tutoring"} ({activeConv.bookings.status})
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="bg-red-50 px-4 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">{error}</div>
        )}

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.map((msg) => {
            const mine = msg.sender_id === userId;
            const previewUrl = msg.attachment_path ? signedImageUrls[msg.attachment_path] : undefined;

            return (
              <div key={msg.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                    mine
                      ? "bg-blue-700 text-white"
                      : "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100"
                  }`}
                >
                  {msg.message_type === "image" && previewUrl && (
                    <button
                      type="button"
                      onClick={() => downloadAttachment(msg.attachment_path!)}
                      className="mb-2 block overflow-hidden rounded-xl border border-white/20"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={previewUrl} alt={msg.attachment_name || "Shared image"} className="max-h-56 w-auto object-cover" />
                    </button>
                  )}

                  {msg.attachment_path && (
                    <button
                      type="button"
                      onClick={() => downloadAttachment(msg.attachment_path!)}
                      className={`mb-1.5 flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        mine ? "bg-white/20 text-white" : "bg-blue-50 text-blue-700 dark:bg-slate-700 dark:text-cyan-300"
                      }`}
                    >
                      {msg.message_type === "image" ? <ImageIcon className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                      <span>{msg.attachment_name || "Attachment"}</span>
                      <Download className="h-3 w-3" />
                    </button>
                  )}

                  <p className="whitespace-pre-wrap">{msg.content}</p>

                  <div className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] ${mine ? "text-blue-100" : "text-slate-400"}`}>
                    <span>{new Date(msg.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    {mine && (
                      <span
                        title={msg.read_at ? `Seen at ${new Date(msg.read_at).toLocaleTimeString()}` : "Delivered"}
                        className="inline-flex items-center gap-0.5 font-semibold"
                      >
                        {msg.is_read ? <CheckCheck className="h-3.5 w-3.5 text-cyan-300" /> : <Check className="h-3.5 w-3.5" />}
                        {msg.is_read ? "Seen" : "Sent"}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {peerTyping && (
            <div className="flex justify-start">
              <div className="rounded-2xl bg-slate-100 px-4 py-2 text-xs italic text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                Participant is typing...
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        <form onSubmit={sendText} className="flex items-center gap-2 border-t border-blue-100 p-3 dark:border-slate-800">
          <input
            ref={fileRef}
            type="file"
            accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.txt"
            className="hidden"
            onChange={handleAttachment}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            title="Attach Image or PDF Document"
          >
            <Paperclip className="h-4 w-4" />
          </button>
          <input
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            placeholder={uploading ? "Uploading attachment..." : "Write a message or attach image/PDF..."}
            className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
