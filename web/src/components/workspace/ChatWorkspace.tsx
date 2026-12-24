"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarCheck,
  Check,
  CheckCheck,
  Download,
  FileText,
  MessageSquare,
  Paperclip,
  Search,
  Send,
  Wifi,
} from "lucide-react";
import type { Conversation, Message, UserRole } from "@/types/database";

type ChatResponse = {
  ok?: boolean;
  error?: string;
  messages?: Message[];
  message?: Message;
  conversations?: Conversation[];
  peerOnline?: boolean;
  peerTyping?: boolean;
  chatLocked?: boolean;
  chatLockReason?: string;
};

function formatTime(value: string | null | undefined, timeZone: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "UTC" }).format(date);
  }
}

function calendarDayKey(date: Date, timeZone: string) {
  if (Number.isNaN(date.getTime())) return "";
  const getKey = (zone: string) => {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value || "00";
    return `${part("year")}-${part("month")}-${part("day")}`;
  };
  try {
    return getKey(timeZone);
  } catch {
    return getKey("UTC");
  }
}

function formatDay(value: string, timeZone: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const dayKey = calendarDayKey(date, timeZone);
  const todayKey = calendarDayKey(new Date(), timeZone);
  const [year, month, day] = todayKey.split("-").map(Number);
  const yesterdayKey = new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
  if (dayKey === todayKey) return "Today";
  if (dayKey === yesterdayKey) return "Yesterday";
  try {
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date);
  }
}

function attachmentUrl(conversationId: string, path: string) {
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `/api/conversations/${encodeURIComponent(conversationId)}/attachments?path=${encodeURIComponent(path)}`;
}

export function ChatWorkspace({
  userId,
  userRole,
  timeZone = "UTC",
  initialConversations,
  initialUnreadCounts = {},
}: {
  userId: string;
  userRole: UserRole;
  timeZone?: string;
  initialConversations: Conversation[];
  initialUnreadCounts?: Record<string, number>;
}) {
  const [conversations, setConversations] = useState<Conversation[]>(initialConversations);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>(initialUnreadCounts);
  const [search, setSearch] = useState("");
  const [activeId, setActiveId] = useState(initialConversations[0]?.id ?? "");
  const [mobileListOpen, setMobileListOpen] = useState(true);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [peerTyping, setPeerTyping] = useState(false);
  const [peerOnline, setPeerOnline] = useState(false);
  const [connected, setConnected] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chatLocked, setChatLocked] = useState(Boolean(initialConversations[0]?.chat_locked));

  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeConv = conversations.find((conversation) => conversation.id === activeId);
  const activePeer = userRole === "student" ? activeConv?.teacher : activeConv?.student;

  const filteredConversations = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return conversations;
    return conversations.filter((conversation) => {
      const peer = userRole === "student" ? conversation.teacher : conversation.student;
      return [
        peer?.full_name ?? "",
        peer?.email ?? "",
        conversation.last_message_preview ?? "",
        conversation.bookings?.booking_ref ?? "",
        conversation.bookings?.subjects?.name ?? "",
      ].join(" ").toLowerCase().includes(term);
    });
  }, [conversations, search, userRole]);

  const refreshConversations = useCallback(async () => {
    const response = await fetch("/api/conversations", { cache: "no-store" });
    const data = await response.json() as ChatResponse;
    if (!response.ok || !Array.isArray(data.conversations)) {
      throw new Error(data.error || "Could not refresh conversations");
    }
    setConversations(data.conversations);
    setUnreadCounts((current) => {
      const next = { ...current };
      data.conversations?.forEach((conversation) => {
        if (next[conversation.id] === undefined) next[conversation.id] = 0;
      });
      return next;
    });
  }, []);

  useEffect(() => {
    let active = true;
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        await refreshConversations();
      } catch {
        // The visible conversations stay available while the next refresh retries.
      } finally {
        loading = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => {
      if (active) void refresh();
    }, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [refreshConversations, userId, userRole]);

  useEffect(() => {
    const threadIsVisible = !mobileListOpen || window.matchMedia("(min-width: 768px)").matches;
    if (!activeId || !threadIsVisible) {
      setMessages([]);
      setConnected(false);
      return;
    }
    let active = true;
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        const response = await fetch(`/api/conversations/${encodeURIComponent(activeId)}/messages`, { cache: "no-store" });
        const data = await response.json() as ChatResponse;
        if (!response.ok || !Array.isArray(data.messages)) throw new Error(data.error || "Messages could not be refreshed");
        if (!active) return;
        setMessages(data.messages);
        setPeerOnline(Boolean(data.peerOnline));
        setPeerTyping(Boolean(data.peerTyping));
        setChatLocked(Boolean(data.chatLocked));
        setUnreadCounts((current) => ({ ...current, [activeId]: 0 }));
        setConnected(true);
      } catch {
        if (active) setConnected(false);
      } finally {
        loading = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2500);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (typingStopRef.current) clearTimeout(typingStopRef.current);
    };
  }, [activeId, mobileListOpen]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, peerTyping]);

  const broadcastTyping = useCallback(async (typing: boolean) => {
    if (!activeId || chatLocked) return;
    await fetch(`/api/conversations/${encodeURIComponent(activeId)}/messages`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ typing }),
    }).catch(() => {});
  }, [activeId, chatLocked]);

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    if (typingStopRef.current) clearTimeout(typingStopRef.current);
    typingTimerRef.current = setTimeout(() => void broadcastTyping(value.trim().length > 0), 250);
    if (value.trim()) typingStopRef.current = setTimeout(() => void broadcastTyping(false), 2800);
  };

  const addMessage = (message: Message) => {
    setMessages((current) => [...current.filter((item) => item.id !== message.id), message]
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))));
    setConversations((current) => current.map((conversation) => conversation.id === message.conversation_id
      ? { ...conversation, last_message_at: message.created_at, last_message_preview: message.content }
      : conversation));
  };

  const sendText = async (event: Pick<React.SyntheticEvent, "preventDefault">) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || !activeId) return;
    setSending(true);
    setError(null);
    void broadcastTyping(false);
    try {
      const response = await fetch(`/api/conversations/${encodeURIComponent(activeId)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = await response.json() as ChatResponse;
      if (!response.ok || !data.message) throw new Error(data.error || "Message could not be sent");
      addMessage(data.message);
      setDraft("");
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Message could not be sent");
    } finally {
      setSending(false);
    }
  };

  const handleAttachment = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !activeId) return;
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("content", draft.trim());
      const response = await fetch(`/api/conversations/${encodeURIComponent(activeId)}/attachments`, {
        method: "POST",
        body: form,
      });
      const data = await response.json() as ChatResponse;
      if (!response.ok || !data.message) throw new Error(data.error || "Attachment could not be sent");
      addMessage(data.message);
      setDraft("");
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Attachment could not be sent");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const downloadAttachment = (path: string) => {
    window.open(attachmentUrl(activeId, path), "_blank", "noopener,noreferrer");
  };

  const totalUnread = Object.values(unreadCounts).reduce((total, count) => total + count, 0);

  return (
    <div className="grid h-[min(78vh,800px)] min-h-[560px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:grid-cols-[minmax(270px,350px)_minmax(0,1fr)] dark:border-slate-800 dark:bg-slate-900">
      <aside className={`${mobileListOpen ? "flex" : "hidden"} min-h-0 flex-col border-r border-slate-200 bg-white md:flex dark:border-slate-800 dark:bg-slate-900`}>
        <div className="border-b border-slate-200 bg-slate-50 px-4 pb-3 pt-4 dark:border-slate-800 dark:bg-slate-950">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-bold">Chats</h2>
            <div className="flex items-center gap-2">
              {totalUnread > 0 && <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white">{totalUnread} new</span>}
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" title={connected ? "Chat connected" : "Connecting to chat"}>
                <Wifi className="h-4 w-4" />
              </span>
            </div>
          </div>
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search chats"
              className="w-full rounded-full border-0 bg-slate-200/70 py-2 pl-9 pr-4 text-sm outline-none ring-0 placeholder:text-slate-500 focus:bg-white focus:ring-1 focus:ring-emerald-500 dark:bg-slate-800 dark:focus:bg-slate-900"
            />
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {filteredConversations.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              {search ? "No chats match your search." : "Your conversations will appear here."}
            </div>
          ) : filteredConversations.map((conversation) => {
            const peer = userRole === "student" ? conversation.teacher : conversation.student;
            const selected = conversation.id === activeId;
            const unread = unreadCounts[conversation.id] ?? 0;
            return (
              <button
                key={conversation.id}
                type="button"
                onClick={() => {
                  setActiveId(conversation.id);
                  setChatLocked(Boolean(conversation.chat_locked));
                  setMobileListOpen(false);
                  setError(null);
                }}
                className={`flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left transition dark:border-slate-800 ${selected ? "bg-slate-100 dark:bg-slate-800" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"}`}
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-emerald-600 to-teal-700 text-base font-bold text-white">
                  {peer?.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={peer.avatar_url} alt={peer.full_name || "Contact"} className="h-full w-full object-cover" />
                  ) : (peer?.full_name || "U").charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{peer?.full_name || peer?.email || "Participant"}</span>
                    <span className={`shrink-0 text-[11px] ${unread ? "font-semibold text-emerald-700" : "text-slate-400"}`}>
                      {formatTime(conversation.last_message_at, timeZone)}
                    </span>
                  </div>
                  {conversation.bookings?.booking_ref && (
                    <div className="mt-0.5 flex items-center gap-1 truncate text-[10px] text-slate-500">
                      <CalendarCheck className="h-3 w-3 shrink-0" />
                      {conversation.bookings.booking_ref}{conversation.bookings.subjects?.name ? ` · ${conversation.bookings.subjects.name}` : ""}
                    </div>
                  )}
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-slate-500 dark:text-slate-400">{conversation.last_message_preview || "Say hello"}</span>
                    {unread > 0 && <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[10px] font-bold text-white">{unread}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      <section className={`${mobileListOpen ? "hidden" : "flex"} min-h-0 flex-col md:flex`}>
        {activeConv ? (
          <>
            <header className="flex min-h-[68px] items-center gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950 sm:px-5">
              <button type="button" onClick={() => setMobileListOpen(true)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-200 md:hidden dark:text-slate-300 dark:hover:bg-slate-800" aria-label="Back to chats">
                <ArrowLeft className="h-5 w-5" />
              </button>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-emerald-600 to-teal-700 text-sm font-bold text-white">
                {activePeer?.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={activePeer.avatar_url} alt={activePeer.full_name || "Contact"} className="h-full w-full object-cover" />
                ) : (activePeer?.full_name || "U").charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{activePeer?.full_name || activePeer?.email || "Conversation"}</div>
                <div className="truncate text-xs text-slate-500">
                  {peerTyping ? "typing…" : peerOnline ? "online" : activeConv.bookings?.subjects?.name || "Messages"}
                </div>
              </div>
              <span className={`hidden items-center gap-1.5 text-[11px] sm:inline-flex ${connected ? "text-emerald-700 dark:text-emerald-400" : "text-amber-600"}`}>
                <span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-500" : "bg-amber-500"}`} />
                {connected ? "Live" : "Reconnecting"}
              </span>
            </header>

            {activeConv.bookings?.booking_ref && (
              <div className="border-b border-emerald-100 bg-emerald-50 px-4 py-2 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200">
                <span className="font-semibold">{activeConv.bookings.subjects?.name || "Tutoring"}</span>
                <span className="mx-1.5 text-emerald-700/50">·</span>
                Booking {activeConv.bookings.booking_ref}
              </div>
            )}

            {!connected && <div className="flex items-center gap-2 bg-amber-50 px-4 py-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200"><Wifi className="h-3.5 w-3.5" /> Reconnecting to live messages. Your loaded chat is still available.</div>}
            {chatLocked && <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100">{activeConv.chat_lock_reason || "This class is complete. Book another class with this teacher to open a new chat."}</div>}
            {error && <div className="bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-200">{error}</div>}

            <div className="min-h-0 flex-1 overflow-y-auto bg-[#efeae2] px-3 py-4 sm:px-6 dark:bg-slate-950">
              {messages.length === 0 ? (
                <div className="mx-auto mt-8 max-w-xs rounded-xl bg-white/80 px-4 py-3 text-center text-xs text-slate-600 shadow-sm dark:bg-slate-900/90 dark:text-slate-300">
                  Messages in this chat are private to you and your conversation partner.
                </div>
              ) : messages.map((message, index) => {
                const mine = message.sender_id === userId;
                const priorMessage = messages[index - 1];
                const showDay = !priorMessage || calendarDayKey(new Date(priorMessage.created_at), timeZone) !== calendarDayKey(new Date(message.created_at), timeZone);
                const fileUrl = message.attachment_path ? attachmentUrl(activeId, message.attachment_path) : "";
                return (
                  <React.Fragment key={message.id}>
                    {showDay && <div className="my-3 flex justify-center"><span className="rounded-lg bg-white/85 px-3 py-1 text-[10px] font-medium text-slate-500 shadow-sm dark:bg-slate-800 dark:text-slate-300">{formatDay(message.created_at, timeZone)}</span></div>}
                    <div className={`mb-1.5 flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm shadow-sm sm:max-w-[72%] ${mine ? "rounded-tr-md bg-[#d9fdd3] text-slate-900 dark:bg-emerald-950 dark:text-emerald-50" : "rounded-tl-md bg-white text-slate-900 dark:bg-slate-800 dark:text-slate-100"}`}>
                        {message.message_type === "image" && fileUrl && (
                          <button type="button" onClick={() => downloadAttachment(message.attachment_path!)} className="mb-1.5 block max-w-full overflow-hidden rounded-xl">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={fileUrl} alt={message.attachment_name || "Shared image"} className="max-h-72 max-w-full object-cover" />
                          </button>
                        )}
                        {message.attachment_path && message.message_type !== "image" && (
                          <button type="button" onClick={() => downloadAttachment(message.attachment_path!)} className="mb-1.5 flex items-center gap-2 rounded-xl bg-black/5 px-2.5 py-2 text-left dark:bg-white/10">
                            <FileText className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-300" />
                            <span className="min-w-0 flex-1 truncate text-xs font-semibold">{message.attachment_name || "Attachment"}</span>
                            <Download className="h-4 w-4 shrink-0" />
                          </button>
                        )}
                        <div className={`mb-1 text-[10px] font-semibold ${mine ? "text-emerald-800/75" : "text-slate-500 dark:text-slate-400"}`}>
                          {message.sender_role === "admin" ? "Admin" : message.sender_role === "teacher" ? "Faculty" : message.sender_role === "student" ? "Student" : message.sender_id === activeConv.teacher_id ? "Faculty" : message.sender_id === activeConv.student_id ? "Student" : "Admin"}
                        </div>
                        {message.content && <p className="whitespace-pre-wrap break-words">{message.content}</p>}
                        <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-slate-500">
                          <span>{formatTime(message.created_at, timeZone)}</span>
                          {mine && <span title={message.read_at ? `Seen at ${formatTime(message.read_at, timeZone)}` : "Sent"} className="inline-flex items-center">
                            {message.is_read ? <CheckCheck className="h-3.5 w-3.5 text-sky-600" /> : <Check className="h-3.5 w-3.5" />}
                          </span>}
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
              {peerTyping && <div className="mb-2 flex justify-start"><div className="rounded-2xl rounded-tl-md bg-white px-3 py-2 text-xs italic text-slate-500 shadow-sm dark:bg-slate-800">typing…</div></div>}
              <div ref={bottomRef} />
            </div>

            <form onSubmit={sendText} className="flex items-center gap-2 border-t border-slate-200 bg-slate-100 px-3 py-3 dark:border-slate-800 dark:bg-slate-900 sm:px-4">
              <input ref={fileRef} type="file" accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.txt" className="hidden" onChange={handleAttachment} />
              <button type="button" disabled={chatLocked || uploading} onClick={() => fileRef.current?.click()} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 disabled:opacity-50 dark:hover:bg-slate-800" title="Attach an image or document" aria-label="Attach an image or document">
                <Paperclip className="h-5 w-5" />
              </button>
              <input
                value={draft}
                disabled={chatLocked}
                onChange={(event) => handleDraftChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    if (!sending && !uploading && draft.trim()) void sendText(event);
                  }
                }}
                placeholder={uploading ? "Uploading…" : "Type a message"}
                className="min-w-0 flex-1 rounded-full border-0 bg-white px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500 dark:bg-slate-800"
              />
              <button type="submit" disabled={chatLocked || sending || uploading || !draft.trim()} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50" aria-label="Send message">
                <Send className="h-4 w-4" />
              </button>
            </form>
          </>
        ) : (
          <div className="hidden flex-1 flex-col items-center justify-center bg-[#f7f8fa] px-8 text-center md:flex dark:bg-slate-950">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"><MessageSquare className="h-7 w-7" /></div>
            <h3 className="text-lg font-semibold">Choose a chat</h3>
            <p className="mt-1 max-w-sm text-sm text-slate-500">Select a student or teacher to view your messages.</p>
          </div>
        )}
      </section>
    </div>
  );
}
