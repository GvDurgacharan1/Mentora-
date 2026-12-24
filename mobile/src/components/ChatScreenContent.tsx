import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { ArrowLeft, Check, CheckCheck, FileText, Image as ImageIcon, Paperclip, Search, Send } from "lucide-react-native";
import {
  callMentoraApi,
  webApiBaseUrl,
} from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, EmptyBox } from "./MentoraUI";

interface ConversationRow {
  id: string;
  student_id: string;
  teacher_id: string;
  booking_id?: string | null;
  chat_locked?: boolean;
  chat_lock_reason?: string | null;
  last_message_at: string;
  last_message_preview: string;
  student?: { full_name: string; email: string } | null;
  teacher?: { full_name: string; email: string } | null;
  bookings?: { booking_ref?: string; subjects?: { name: string } | null } | null;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_role?: "student" | "teacher" | "admin";
  content: string;
  message_type: "text" | "file" | "image" | "booking_event";
  attachment_path: string | null;
  attachment_name: string | null;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
}

interface ChatApiResponse {
  error?: string;
  conversations?: ConversationRow[];
  messages?: MessageRow[];
  message?: MessageRow;
  peerTyping?: boolean;
  chatLocked?: boolean;
  chatLockReason?: string;
}

export function ChatScreenContent() {
  const { profile, user } = useAuth();
  const { colors } = useMentoraTheme();
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [activeConv, setActiveConv] = useState<ConversationRow | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState("");
  const [peerTyping, setPeerTyping] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [chatLocked, setChatLocked] = useState(false);

  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resolvedImagePathsRef = useRef(new Set<string>());

  const loadConversations = useCallback(async () => {
    if (!profile || !user) return;
    const response = await callMentoraApi<ChatApiResponse>("/api/conversations", {}, user);
    if (!response.ok) throw new Error(response.data.error || "Could not load conversations");
    const rows = response.data.conversations || [];
    setConversations(rows);
    setUnreadCounts((current) => Object.fromEntries(rows.map((row) => [row.id, current[row.id] || 0])));
  }, [profile, user]);

  useEffect(() => {
    const initialLoad = setTimeout(() => {
      void loadConversations().catch(() => {
        setStatusMsg("Could not load conversations. Check your connection and sign-in, then retry.");
      });
    }, 0);
    return () => clearTimeout(initialLoad);
  }, [loadConversations]);

  useEffect(() => {
    if (!profile || !user) return;
    let active = true;
    const timer = setInterval(() => {
      if (active) void loadConversations().catch(() => {});
    }, 10_000);
    return () => { active = false; clearInterval(timer); };
  }, [loadConversations, profile, user]);

  const fetchAttachmentUrl = useCallback(async (conversationId: string, path: string) => {
    const token = user ? await user.getIdToken() : null;
    const response = await fetch(`${webApiBaseUrl}/api/conversations/${encodeURIComponent(conversationId)}/attachments?path=${encodeURIComponent(path)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!response.ok) throw new Error("Attachment could not be opened");
    return response.url;
  }, [user]);

  const resolveImages = useCallback(async (rows: MessageRow[], conversationId: string) => {
    const imgs = rows.filter((r) => r.message_type === "image" && r.attachment_path);
    if (imgs.length === 0) return;
    const next: Record<string, string> = {};
    for (const r of imgs) {
      if (resolvedImagePathsRef.current.has(r.attachment_path!)) continue;
      try {
        const url = await fetchAttachmentUrl(conversationId, r.attachment_path!);
        resolvedImagePathsRef.current.add(r.attachment_path!);
        next[r.attachment_path!] = url;
      } catch {
        // Keep text and attachment details visible while the image endpoint retries.
      }
    }
    if (Object.keys(next).length > 0) setImageUrls((prev) => ({ ...prev, ...next }));
  }, [fetchAttachmentUrl]);

  useEffect(() => {
    if (!activeConv || !profile) return;

    let active = true;
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      const response = await callMentoraApi<ChatApiResponse>(`/api/conversations/${encodeURIComponent(activeConv.id)}/messages`, {}, user).catch(() => null);
      if (active && response?.ok) {
        const rows = response.data.messages || [];
        setMessages(rows);
        setPeerTyping(Boolean(response.data.peerTyping));
        setChatLocked(Boolean(response.data.chatLocked));
        setUnreadCounts((prev) => ({ ...prev, [activeConv.id]: 0 }));
        setStatusMsg(null);
        void resolveImages(rows, activeConv.id);
      } else if (active && response) {
        setStatusMsg(response.data.error || "Messages are unavailable for this conversation.");
      }
      loading = false;
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 3_000);
    return () => {
      active = false;
      clearInterval(timer);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [activeConv, profile, resolveImages, user]);

  const broadcastTyping = (isTyping: boolean) => {
    if (!activeConv || !profile || chatLocked) return;
    void callMentoraApi<ChatApiResponse>(`/api/conversations/${encodeURIComponent(activeConv.id)}/messages`, {
      method: "PATCH",
      body: JSON.stringify({ typing: isTyping }),
    }, user).catch(() => {});
  };

  const onDraftChange = (val: string) => {
    setDraft(val);
    broadcastTyping(val.trim().length > 0);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (val.trim().length > 0) {
      typingTimeoutRef.current = setTimeout(() => broadcastTyping(false), 2400);
    }
  };

  const sendMessage = async () => {
    if (!draft.trim() || !activeConv || !profile || chatLocked) return;
    broadcastTyping(false);
    try {
      const response = await callMentoraApi<ChatApiResponse>(`/api/conversations/${encodeURIComponent(activeConv.id)}/messages`, {
        method: "POST",
        body: JSON.stringify({ content: draft.trim() }),
      }, user);
      if (!response.ok || !response.data.message) throw new Error(response.data.error || "Could not send message");
      setMessages((current) => [...current.filter((item) => item.id !== response.data.message!.id), response.data.message!]);
      setDraft("");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not send message");
    }
  };

  const uploadUri = async (uri: string, name: string, mime: string, messageType: "image" | "file") => {
    if (!activeConv || !profile || chatLocked) return;
    try {
      const form = new FormData();
      form.append("file", { uri, name, type: mime || (messageType === "image" ? "image/jpeg" : "application/octet-stream") } as unknown as Blob);
      form.append("content", draft.trim());
      const response = await callMentoraApi<ChatApiResponse>(`/api/conversations/${encodeURIComponent(activeConv.id)}/attachments`, {
        method: "POST",
        body: form,
      }, user);
      if (!response.ok || !response.data.message) throw new Error(response.data.error || "Upload failed");
      const inserted = response.data.message;
      setMessages((current) => [...current.filter((item) => item.id !== inserted.id), inserted]);
      if (inserted.attachment_path && inserted.message_type === "image") void resolveImages([inserted], activeConv.id);
      setDraft("");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Upload failed");
    }
  };

  const pickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85 });
    if (!res.canceled && res.assets?.[0]) {
      const asset = res.assets[0];
      const name = asset.fileName || `photo_${Date.now()}.jpg`;
      await uploadUri(asset.uri, name, asset.mimeType || "image/jpeg", "image");
    }
  };

  const attachFile = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    const isImg = (asset.mimeType || "").startsWith("image/");
    await uploadUri(asset.uri, asset.name, asset.mimeType || "application/pdf", isImg ? "image" : "file");
  };

  const openAttachment = async (path: string) => {
    if (!activeConv) return;
    try {
      const url = await fetchAttachmentUrl(activeConv.id, path);
      await Linking.openURL(url);
    } catch {
      setStatusMsg("Attachment could not be opened. Please try again.");
    }
  };

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => {
      const peer = profile?.role === "student" ? c.teacher : c.student;
      return (
        (peer?.full_name || "").toLowerCase().includes(q) ||
        c.last_message_preview.toLowerCase().includes(q) ||
        (c.bookings?.booking_ref || "").toLowerCase().includes(q)
      );
    });
  }, [conversations, profile?.role, search]);

  if (!activeConv) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Text style={[styles.heading, { color: colors.text }]}>Messages</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>Real-time chat synced across Web & Expo Go</Text>
        {statusMsg && <Text style={{ color: colors.error, fontSize: 12, paddingVertical: 4 }}>{statusMsg}</Text>}
        <View style={[styles.searchRow, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Search size={16} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search conversations or booking ref..."
            placeholderTextColor={colors.textMuted}
            style={{ flex: 1, color: colors.text, fontSize: 13 }}
          />
        </View>
        {filteredConversations.length === 0 ? (
          <EmptyBox title="No conversations yet" subtitle="Conversations open when you book or confirm a session." />
        ) : (
          <FlatList
            data={filteredConversations}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ gap: 10, paddingTop: 10 }}
            renderItem={({ item }) => {
              const peer = profile?.role === "student" ? item.teacher : item.student;
              const unread = unreadCounts[item.id] ?? 0;
              return (
                <Pressable onPress={() => { setPeerTyping(false); setChatLocked(Boolean(item.chat_locked)); setActiveConv(item); }}>
                  <Card>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <Text style={[styles.peerName, { color: colors.text }]}>{peer?.full_name || peer?.email || "User"}</Text>
                      {unread > 0 && (
                        <View style={{ backgroundColor: colors.secondary, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
                          <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "700" }}>{unread}</Text>
                        </View>
                      )}
                    </View>
                    {item.bookings?.booking_ref && (
                      <Text style={{ color: colors.purple, fontSize: 11, fontWeight: "700", marginTop: 2 }}>
                        {item.bookings.booking_ref} • {item.bookings.subjects?.name || "Session"}{item.chat_locked ? " • Chat closed" : ""}
                      </Text>
                    )}
                    <Text style={[styles.preview, { color: colors.textMuted }]} numberOfLines={1}>
                      {item.last_message_preview || "Tap to open conversation"}
                    </Text>
                  </Card>
                </Pressable>
              );
            }}
          />
        )}
      </View>
    );
  }

  const peer = profile?.role === "student" ? activeConv.teacher : activeConv.student;
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.threadHeader, { borderBottomColor: colors.border }]}>
        <Pressable onPress={() => setActiveConv(null)} style={{ padding: 6 }}>
          <ArrowLeft color={colors.text} size={22} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.peerName, { color: colors.text }]}>{peer?.full_name || "Conversation"}</Text>
          <Text style={{ fontSize: 11, color: peerTyping ? colors.secondary : colors.success }}>
            {peerTyping ? "Typing..." : chatLocked ? "Class complete · chat closed" : activeConv.bookings?.booking_ref ? `Booking ${activeConv.bookings.booking_ref}` : "Connected"}
          </Text>
        </View>
      </View>

      {statusMsg && <Text style={{ color: colors.error, fontSize: 12, paddingVertical: 4 }}>{statusMsg}</Text>}
      {chatLocked && <Text style={{ color: colors.textMuted, fontSize: 12, paddingVertical: 8 }}>{activeConv.chat_lock_reason || "This class is complete. Book another class with this teacher to open a new chat."}</Text>}

      <FlatList
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ gap: 8, paddingVertical: 12 }}
        renderItem={({ item }) => {
          const mine = item.sender_id === profile?.id;
          const imgUri = item.attachment_path ? imageUrls[item.attachment_path] : undefined;
          return (
            <View style={{ alignItems: mine ? "flex-end" : "flex-start" }}>
              <View style={[styles.bubble, { backgroundColor: mine ? colors.secondary : colors.surfaceVariant }]}>
                <Text style={{ color: mine ? "#DBEAFE" : colors.textMuted, fontSize: 10, fontWeight: "700", marginBottom: 3 }}>
                  {item.sender_role === "admin" ? "Admin" : item.sender_role === "teacher" ? "Faculty" : item.sender_role === "student" ? "Student" : item.sender_id === activeConv.teacher_id ? "Faculty" : item.sender_id === activeConv.student_id ? "Student" : "Admin"}
                </Text>
                {imgUri && (
                  <Pressable onPress={() => item.attachment_path && openAttachment(item.attachment_path)}>
                    <Image source={{ uri: imgUri }} style={{ width: 180, height: 120, borderRadius: 10, marginBottom: 6 }} />
                  </Pressable>
                )}
                {item.attachment_path && (
                  <Pressable onPress={() => openAttachment(item.attachment_path!)} style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 4 }}>
                    <FileText size={13} color={mine ? "#E0F2FE" : colors.purple} />
                    <Text style={{ fontSize: 11, fontWeight: "700", color: mine ? "#E0F2FE" : colors.purple }}>
                      {item.attachment_name || "Attachment"}
                    </Text>
                  </Pressable>
                )}
                <Text style={{ color: mine ? "#FFFFFF" : colors.text, fontSize: 14 }}>{item.content}</Text>
                <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: 4, marginTop: 4 }}>
                  <Text style={{ fontSize: 10, color: mine ? "#DBEAFE" : colors.textMuted }}>
                    {new Date(item.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </Text>
                  {mine && (
                    item.is_read ? <CheckCheck size={12} color="#67E8F9" /> : <Check size={12} color="#DBEAFE" />
                  )}
                </View>
              </View>
            </View>
          );
        }}
      />

      <View style={styles.inputRow}>
        <Pressable disabled={chatLocked} onPress={pickImage} style={[styles.iconBtn, { borderColor: colors.border, backgroundColor: colors.surface, opacity: chatLocked ? 0.45 : 1 }]}>
          <ImageIcon color={colors.text} size={18} />
        </Pressable>
        <Pressable disabled={chatLocked} onPress={attachFile} style={[styles.iconBtn, { borderColor: colors.border, backgroundColor: colors.surface, opacity: chatLocked ? 0.45 : 1 }]}>
          <Paperclip color={colors.text} size={18} />
        </Pressable>
        <TextInput
          value={draft}
          editable={!chatLocked}
          onChangeText={onDraftChange}
          placeholder="Message..."
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
        />
        <Pressable disabled={chatLocked} onPress={sendMessage} style={[styles.sendBtn, { backgroundColor: colors.secondary, opacity: chatLocked ? 0.45 : 1 }]}>
          <Send color="#FFFFFF" size={18} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  heading: { fontSize: 24, fontWeight: "800" },
  sub: { fontSize: 13, marginTop: 2 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, height: 42, marginTop: 10 },
  peerName: { fontSize: 15, fontWeight: "700" },
  preview: { fontSize: 13, marginTop: 3 },
  threadHeader: { flexDirection: "row", alignItems: "center", gap: 10, paddingBottom: 10, borderBottomWidth: 1 },
  bubble: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, maxWidth: "82%" },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 8 },
  iconBtn: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, height: 40, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  sendBtn: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
});
