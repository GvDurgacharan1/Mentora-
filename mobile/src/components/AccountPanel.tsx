import React, { useEffect, useRef, useState } from "react";
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as Notifications from "expo-notifications";
import * as ImagePicker from "expo-image-picker";
import { Bell, Camera, Moon, Sun } from "lucide-react-native";
import { doc, setDoc, updateDoc } from "firebase/firestore";
import { callMentoraApi, COLLECTIONS, firestoreDb, resolveStorageUrl, uploadBlobToStorage } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, PrimaryButton, StatusPill } from "./MentoraUI";
import { LegalHelpModal } from "./LegalHelpModal";

interface NotificationRow {
  id: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export function AccountPanel({ extraSection, initialSection = "settings", standalone = false }: {
  extraSection?: React.ReactNode;
  initialSection?: "payments" | "settings" | "support" | "profile";
  standalone?: boolean;
}) {
  const { profile, user, refreshProfile, signOut } = useAuth();
  const { colors, mode, setMode } = useMentoraTheme();

  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [phone, setPhone] = useState(profile?.phone || "");
  const [bio, setBio] = useState(profile?.bio || "");
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || "");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketBody, setTicketBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [legalTab, setLegalTab] = useState<number | null>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const sectionOffsets = useRef<Record<string, number>>({});

  const rememberSection = (section: string) => (event: { nativeEvent: { layout: { y: number } } }) => {
    const y = event.nativeEvent.layout.y;
    sectionOffsets.current[section] = y;
    if (initialSection === section) {
      // Section layout events occur after render, so scrolling can safely use the ref here.
      // eslint-disable-next-line react-hooks/refs
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: false }));
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      const y = sectionOffsets.current[initialSection];
      if (Number.isFinite(y)) scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: false });
    }, 120);
    return () => clearTimeout(timer);
  }, [initialSection]);

  useEffect(() => {
    if (!profile) return;
    // The profile context is the external source for these editable draft fields.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFullName(profile.full_name || "");
    setPhone(profile.phone || "");
    setBio(profile.bio || "");
    setAvatarUrl(profile.avatar_url || "");

    let active = true;
    if (profile.avatar_url) {
      void resolveStorageUrl(profile.avatar_url).then((url) => {
        if (active && url) setAvatarUrl(url);
      });
    }
    callMentoraApi<{ items?: NotificationRow[] }>("/api/notifications", {}, user)
      .then((response) => {
        if (!active || !response.ok) return;
        setNotifications((response.data.items || []).slice(0, 10));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [profile, user]);

  const saveProfile = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      await updateDoc(doc(firestoreDb, COLLECTIONS.PROFILES, profile.id), {
        full_name: fullName,
        phone,
        bio,
        updated_at: new Date().toISOString(),
      });
      await refreshProfile();
      Alert.alert("Saved", "Profile updated.");
    } catch (err) {
      Alert.alert("Error", err instanceof Error ? err.message : "Could not save profile");
    } finally {
      setSaving(false);
    }
  };

  const uploadProfilePhoto = async () => {
    if (!profile) return;
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.82,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    setUploadingAvatar(true);
    try {
      const extension = asset.fileName?.split(".").pop() || "jpg";
      const path = `avatars/${profile.id}/avatar_${Date.now()}.${extension}`;
      await uploadBlobToStorage(path, asset.uri, asset.mimeType || "image/jpeg");
      const url = await resolveStorageUrl(path);
      if (!url) throw new Error("The uploaded photo could not be opened.");
      await updateDoc(doc(firestoreDb, COLLECTIONS.PROFILES, profile.id), {
        avatar_url: url,
        updated_at: new Date().toISOString(),
      });
      setAvatarUrl(url);
      await refreshProfile();
      Alert.alert("Photo updated", "Your profile photo is now saved.");
    } catch (error) {
      Alert.alert("Upload failed", error instanceof Error ? error.message : "Could not upload profile photo.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const triggerTestNotification = async () => {
    const perms = await Notifications.requestPermissionsAsync();
    if (!perms.granted) {
      Alert.alert("Permission required", "Enable notification permissions to preview alerts.");
      return;
    }
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "MENTORA Class Reminder",
        body: "Native Expo notifications are active for bookings and chat alerts.",
      },
      trigger: null,
    });
  };

  const submitTicket = async () => {
    if (!profile || !ticketSubject.trim()) return;
    try {
      const id = `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(firestoreDb, COLLECTIONS.COMPLAINTS, id), {
        id,
        reporter_id: profile.id,
        reported_user_id: null,
        booking_id: null,
        category: "technical",
        subject: ticketSubject.trim(),
        description: ticketBody.trim() || ticketSubject.trim(),
        status: "open",
        resolution_notes: null,
        created_at: new Date().toISOString(),
      });
      setTicketSubject("");
      setTicketBody("");
      Alert.alert("Submitted", "Support ticket sent to MENTORA administrators.");
    } catch (err) {
      Alert.alert("Error", err instanceof Error ? err.message : "Could not submit ticket");
    }
  };

  return (
    <ScrollView ref={scrollRef} style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.scroll}>
      {(!standalone || initialSection === "profile") && (
        <Card>
          <View style={styles.rowBetween}>
            <View>
              <Text style={[styles.title, { color: colors.text }]}>{profile?.full_name || profile?.email}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>{profile?.email}</Text>
            </View>
            <StatusPill status={profile?.role || "student"} />
          </View>
        </Card>
      )}

      {(!standalone || initialSection === "settings") && <View onLayout={rememberSection("settings")}>
        <Card>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Appearance (Light / Dark)</Text>
          <View style={styles.chipRow}>
            {(["light", "dark", "system"] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => setMode(m)}
                style={[
                  styles.chip,
                  {
                    borderColor: mode === m ? colors.secondary : colors.border,
                    backgroundColor: mode === m ? `${colors.secondary}20` : "transparent",
                  },
                ]}
              >
                {m === "dark" ? <Moon size={14} color={colors.text} /> : <Sun size={14} color={colors.text} />}
                <Text style={{ color: colors.text, fontSize: 12, fontWeight: "700", textTransform: "capitalize" }}>{m}</Text>
              </Pressable>
            ))}
          </View>
        </Card>

        <Card>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Profile Details</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 }}>
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={{ width: 56, height: 56, borderRadius: 18 }} />
            ) : (
              <View style={{ width: 56, height: 56, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary }}>
                <Text style={{ color: "#FFFFFF", fontSize: 20, fontWeight: "800" }}>{(fullName || profile?.email || "M").charAt(0).toUpperCase()}</Text>
              </View>
            )}
            <Pressable disabled={uploadingAvatar} onPress={() => void uploadProfilePhoto()} style={[styles.inlineAction, { opacity: uploadingAvatar ? 0.6 : 1 }]}>
              <Camera size={15} color={colors.secondary} />
              <Text style={{ color: colors.secondary, fontSize: 12, fontWeight: "700" }}>{uploadingAvatar ? "Uploading…" : "Upload photo"}</Text>
            </Pressable>
          </View>
          <TextInput value={fullName} onChangeText={setFullName} placeholder="Full Name" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <TextInput value={phone} onChangeText={setPhone} placeholder="Phone Number" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <TextInput value={bio} onChangeText={setBio} placeholder="Bio" placeholderTextColor={colors.textMuted} multiline style={[styles.input, { color: colors.text, borderColor: colors.border, minHeight: 68 }]} />
          <PrimaryButton title="Save Profile" onPress={saveProfile} loading={saving} />
        </Card>
      </View>}

      {(!standalone || initialSection === "payments") && <View onLayout={rememberSection("payments")}>{extraSection}</View>}

      {!standalone && <Card>
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Notifications ({notifications.filter((n) => !n.is_read).length})</Text>
          <Pressable onPress={triggerTestNotification} style={styles.inlineAction}>
            <Bell size={14} color={colors.secondary} />
            <Text style={{ color: colors.secondary, fontSize: 12, fontWeight: "700" }}>Test Alert</Text>
          </Pressable>
        </View>
        {notifications.length === 0 ? (
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>No notifications yet.</Text>
        ) : (
          notifications.map((n) => (
            <Pressable
              key={n.id}
              onPress={async () => {
                try {
                  const response = await callMentoraApi<{ error?: string }>("/api/notifications", {
                    method: "POST",
                    body: JSON.stringify({ action: "mark_read", id: n.id }),
                  }, user);
                  if (!response.ok) throw new Error(response.data.error || "Could not update notification");
                  setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
                } catch {
                  Alert.alert("Could not update notification", "Please check your connection and try again.");
                }
              }}
              style={[styles.notifItem, { borderColor: colors.border, opacity: n.is_read ? 0.65 : 1 }]}
            >
              <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>{n.title}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>{n.body}</Text>
            </Pressable>
          ))
        )}
      </Card>}

      {(!standalone || initialSection === "support") && <View onLayout={rememberSection("support")}>
        <Card>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Support Ticket</Text>
          <TextInput value={ticketSubject} onChangeText={setTicketSubject} placeholder="Issue Subject" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <TextInput value={ticketBody} onChangeText={setTicketBody} placeholder="Describe how we can help..." placeholderTextColor={colors.textMuted} multiline style={[styles.input, { color: colors.text, borderColor: colors.border, minHeight: 68 }]} />
          <PrimaryButton title="Submit Ticket" onPress={submitTicket} variant="outline" />
        </Card>

        <Card>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Help Centre &amp; Platform Policies</Text>
          <View style={styles.chipRow}>
            <Pressable onPress={() => setLegalTab(0)} style={[styles.chip, { borderColor: colors.border }]}>
              <Text style={{ color: colors.secondary, fontSize: 12, fontWeight: "700" }}>Help Centre</Text>
            </Pressable>
            <Pressable onPress={() => setLegalTab(3)} style={[styles.chip, { borderColor: colors.border }]}>
              <Text style={{ color: colors.secondary, fontSize: 12, fontWeight: "700" }}>Cancellation Policy</Text>
            </Pressable>
          </View>
          <View style={[styles.chipRow, { marginTop: 8 }]}>
            <Pressable onPress={() => setLegalTab(1)} style={[styles.chip, { borderColor: colors.border }]}>
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: "600" }}>Privacy Policy</Text>
            </Pressable>
            <Pressable onPress={() => setLegalTab(2)} style={[styles.chip, { borderColor: colors.border }]}>
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: "600" }}>Terms &amp; Conditions</Text>
            </Pressable>
          </View>
        </Card>
      </View>}

      {(!standalone || initialSection === "profile") && <PrimaryButton title="Sign Out" onPress={signOut} variant="danger" />}
      <View style={{ height: 24 }} />
      <LegalHelpModal visible={legalTab !== null} initialTab={legalTab ?? 0} onClose={() => setLegalTab(null)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 14 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 18, fontWeight: "800" },
  sectionTitle: { fontSize: 15, fontWeight: "800", marginBottom: 10 },
  chipRow: { flexDirection: "row", gap: 8 },
  chip: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1, borderRadius: 12, paddingVertical: 10 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 10 },
  inlineAction: { flexDirection: "row", alignItems: "center", gap: 4 },
  notifItem: { borderTopWidth: 1, paddingVertical: 10, gap: 2 },
});
