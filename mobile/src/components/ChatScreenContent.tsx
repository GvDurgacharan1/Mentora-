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
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  COLLECTIONS,
  fetchCollectionFiltered,
  fetchDocsMap,
  firestoreDb,
  resolveStorageUrl,
  uploadBlobToStorage,
} from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, EmptyBox } from "./MentoraUI";

interface ConversationRow {
  id: string;
  student_id: string;
  teacher_id: string;
  booking_id?: string | null;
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
  content: string;
  message_type: "text" | "file" | "image" | "booking_event";
  attachment_path: string | null;
  attachment_name: string | null;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
}

export function ChatScreenContent() {
  const { profile } = useAuth();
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

  const channelRef = useRef<null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTypingRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadConversations = useCallback(async () => {
    if (!profile) return;
    const roleField = profile.role === "student" ? "student_id" : "teacher_id";
    const rawConvs = await fetchCollectionFiltered<ConversationRow>(
      COLLECTIONS.CONVERSATIONS,
      roleField,
      profile.id
    );
    const peerIds = rawConvs.flatMap((c) => [c.student_id, c.teacher_id]);
    const bookingIds = rawConvs.map((c) => c.booking_id);
    const [pMap, bMap] = await Promise.all([
      fetchDocsMap<{ id: string; full_name: string; email: string }>(COLLECTIONS.PROFILES, peerIds),
      fetchDocsMap<{ id: string; booking_ref?: string; subject_id?: string }>(
        COLLECTIONS.BOOKINGS,
        bookingIds
      ),
    ]);
    const subMap = await fetchDocsMap<{ id: string; name: string }>(
      COLLECTIONS.SUBJECTS,
      Object.values(bMap).map((b) => b.subject_id)
    );

    const hydrated = rawConvs
      .map((c) => {
        const bk = c.booking_id ? bMap[c.booking_id] : undefined;
        return {
          ...c,
          student: pMap[c.student_id] ?? null,
          teacher: pMap[c.teacher_id] ?? null,
          bookings: bk
            ? {
                booking_ref: bk.booking_ref,
                subjects: bk.subject_id ? subMap[bk.subject_id] ?? null : null,
              }
            : null,
        };
      })
      .sort((a, b) => (a.last_message_at < b.last_message_at ? 1 : -1));

    setConversations(hydrated);

    const unreadMap: Record<string, number> = {};
    await Promise.all(
      hydrated.map(async (c) => {
        const snap = await getDocs(
          query(
            collection(firestoreDb, COLLECTIONS.MESSAGES),
            where("conversation_id", "==", c.id),
            where("is_read", "==", false)
          )
        );
        const count = snap.docs.filter((d) => d.data().sender_id !== profile.id).length;
        if (count > 0) unreadMap[c.id] = count;
      })
    );
    setUnreadCounts(unreadMap);
  }, [profile]);

  useEffect(() => {
    setStatusMsg(null);
    void loadConversations().catch(() => {
      setStatusMsg("Could not load conversations. Check your connection and sign-in, then retry.");
    });
  }, [loadConversations]);

  const resolveImages = useCallback(async (rows: MessageRow[]) => {
    const imgs = rows.filter((r) => r.message_type === "image" && r.attachment_path);
    if (imgs.length === 0) return;
    const next: Record<string, string> = {};
    for (const r of imgs) {
      const url = await resolveStorageUrl(r.attachment_path!);
      if (url) next[r.attachment_path!] = url;
    }
    if (Object.keys(next).length > 0) setImageUrls((prev) => ({ ...prev, ...next }));
  }, []);

  useEffect(() => {
    if (!activeConv || !profile) return;
    setPeerTyping(false);

    const markRead = async (list: MessageRow[]) => {
      const unreadForeign = list.filter((m) => m.sender_id !== profile.id && !m.is_read);
      if (unreadForeign.length === 0) {
        setUnreadCounts((prev) => ({ ...prev, [activeConv.id]: 0 }));
        return;
      }
      const batch = writeBatch(firestoreDb);
      const now = new Date().toISOString();
      unreadForeign.forEach((m) => {
        batch.update(doc(firestoreDb, COLLECTIONS.MESSAGES, m.id), {
          is_read: true,
          read_at: now,
        });
      });
      await batch.commit().catch(() => {});
      setUnreadCounts((prev) => ({ ...prev, [activeConv.id]: 0 }));
    };

    const msgsQ = query(
      collection(firestoreDb, COLLECTIONS.MESSAGES),
      where("conversation_id", "==", activeConv.id)
    );
    const unsubMsgs = onSnapshot(msgsQ, (snapshot) => {
      const rows = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }) as MessageRow)
        .sort((a, b) => (a.created_at > b.created_at ? 1 : -1));
      setMessages(rows);
      resolveImages(rows);
      markRead(rows);
    }, () => {
      setMessages([]);
      setStatusMsg("Messages are unavailable for this conversation. Please reopen it or contact support.");
    });

    const convDocRef = doc(firestoreDb, COLLECTIONS.CONVERSATIONS, activeConv.id);
    const unsubConv = onSnapshot(convDocRef, (snap) => {
      const data = snap.data() as { typing_by?: Record<string, string | null> } | undefined;
      if (data?.typing_by) {
        const peerTs = Object.entries(data.typing_by).find(([k]) => k !== profile.id)?.[1];
        const fresh = Boolean(peerTs && Date.now() - Date.parse(peerTs) < 4000);
        setPeerTyping(fresh);
      }
    }, () => {
      setPeerTyping(false);
      setStatusMsg("Live conversation updates are unavailable. Please check your sign-in and try again.");
    });

    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (hideTypingRef.current) clearTimeout(hideTypingRef.current);
      unsubMsgs();
      unsubConv();
    };
  }, [activeConv, profile, resolveImages]);

  const broadcastTyping = (isTyping: boolean) => {
    if (!activeConv || !profile) return;
    updateDoc(doc(firestoreDb, COLLECTIONS.CONVERSATIONS, activeConv.id), {
      [`typing_by.${profile.id}`]: isTyping ? new Date().toISOString() : null,
    }).catch(() => {});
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
    if (!draft.trim() || !activeConv || !profile) return;
    broadcastTyping(false);
    try {
      const now = new Date().toISOString();
      const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const msgDoc: MessageRow = {
        id,
        conversation_id: activeConv.id,
        sender_id: profile.id,
        content: draft.trim(),
        message_type: "text",
        attachment_path: null,
        attachment_name: null,
        is_read: false,
        read_at: null,
        created_at: now,
      };
      await setDoc(doc(firestoreDb, COLLECTIONS.MESSAGES, id), msgDoc);
      await updateDoc(doc(firestoreDb, COLLECTIONS.CONVERSATIONS, activeConv.id), {
        last_message_at: now,
        last_message_preview: msgDoc.content,
        updated_at: now,
      }).catch(() => {});
      setDraft("");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not send message");
    }
  };

  const uploadUri = async (uri: string, name: string, mime: string, messageType: "image" | "file") => {
    if (!activeConv || !profile) return;
    try {
      const path = `chat-attachments/${activeConv.id}/${Date.now()}_${name.replace(/\s+/g, "_")}`;
      await uploadBlobToStorage(path, uri, mime || "application/octet-stream");
      const now = new Date().toISOString();
      const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const inserted: MessageRow = {
        id,
        conversation_id: activeConv.id,
        sender_id: profile.id,
        content: draft.trim() || `Shared ${name}`,
        message_type: messageType,
        attachment_path: path,
        attachment_name: name,
        is_read: false,
        read_at: null,
        created_at: now,
      };
      await setDoc(doc(firestoreDb, COLLECTIONS.MESSAGES, id), inserted);
      await updateDoc(doc(firestoreDb, COLLECTIONS.CONVERSATIONS, activeConv.id), {
        last_message_at: now,
        last_message_preview: inserted.content,
        updated_at: now,
      }).catch(() => {});
      resolveImages([inserted]);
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
    const url = await resolveStorageUrl(path);
    if (url) Linking.openURL(url);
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
                <Pressable onPress={() => setActiveConv(item)}>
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
                        {item.bookings.booking_ref} • {item.bookings.subjects?.name || "Session"}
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
            {peerTyping ? "Typing..." : activeConv.bookings?.booking_ref ? `Booking ${activeConv.bookings.booking_ref}` : "Realtime Connected"}
          </Text>
        </View>
      </View>

      {statusMsg && <Text style={{ color: colors.error, fontSize: 12, paddingVertical: 4 }}>{statusMsg}</Text>}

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
        <Pressable onPress={pickImage} style={[styles.iconBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <ImageIcon color={colors.text} size={18} />
        </Pressable>
        <Pressable onPress={attachFile} style={[styles.iconBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Paperclip color={colors.text} size={18} />
        </Pressable>
        <TextInput
          value={draft}
          onChangeText={onDraftChange}
          placeholder="Message..."
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
        />
        <Pressable onPress={sendMessage} style={[styles.sendBtn, { backgroundColor: colors.secondary }]}>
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
