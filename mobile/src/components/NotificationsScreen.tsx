import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { CheckCheck, CheckCircle2 } from "lucide-react-native";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card } from "@/components/MentoraUI";
import { callMentoraApi } from "@/lib/firebase";

interface NotificationRow {
  id: string;
  title?: string;
  body?: string;
  type?: string;
  is_read?: boolean;
  created_at?: string;
}

function displayDate(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

export function NotificationsScreen() {
  const { profile, user } = useAuth();
  const { colors } = useMentoraTheme();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!profile?.id) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadFailed(false);
    let active = true;
    callMentoraApi<{ items?: NotificationRow[]; error?: string }>("/api/notifications", {}, user)
      .then((response) => {
        if (!active) return;
        if (!response.ok) throw new Error(response.data.error || "Could not load notifications.");
        setItems(response.data.items || []);
        setLoading(false);
        setLoadFailed(false);
      })
      .catch(() => {
        if (!active) return;
        setItems([]);
        setLoading(false);
        setLoadFailed(true);
      });
    return () => { active = false; };
  }, [profile?.id, profile?.role, reloadToken, user]);

  const markRead = async (item: NotificationRow) => {
    if (item.is_read) return;
    try {
      const response = await callMentoraApi<{ error?: string }>("/api/notifications", {
        method: "POST",
        body: JSON.stringify({ action: "mark_read", id: item.id }),
      }, user);
      if (!response.ok) throw new Error(response.data.error || "Please try again.");
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, is_read: true } : row));
    } catch (error) {
      Alert.alert("Could not update notification", error instanceof Error ? error.message : "Please try again.");
    }
  };

  const markAllRead = async () => {
    const unread = items.filter((item) => !item.is_read);
    if (unread.length === 0) return;
    setSaving(true);
    try {
      const response = await callMentoraApi<{ error?: string }>("/api/notifications", {
        method: "POST",
        body: JSON.stringify({ action: "mark_all_read" }),
      }, user);
      if (!response.ok) throw new Error(response.data.error || "Please try again.");
      setItems((current) => current.map((item) => ({ ...item, is_read: true })));
    } catch (error) {
      Alert.alert("Could not update notifications", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const unreadCount = items.filter((item) => !item.is_read).length;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => setReloadToken((value) => value + 1)} />}>
      <View style={styles.headingRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text }]}>Notifications</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            {unreadCount ? `${unreadCount} unread update${unreadCount === 1 ? "" : "s"}` : "You are all caught up"}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={!unreadCount || saving}
          onPress={markAllRead}
          style={[styles.markAll, { backgroundColor: `${colors.secondary}14`, opacity: !unreadCount || saving ? 0.5 : 1 }]}
        >
          {saving ? <ActivityIndicator size="small" color={colors.secondary} /> : <CheckCheck size={16} color={colors.secondary} />}
          <Text style={{ color: colors.secondary, fontSize: 12, fontWeight: "800" }}>Mark all read</Text>
        </Pressable>
      </View>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        {loading ? (
          <View style={styles.stateBox}><ActivityIndicator color={colors.secondary} /><Text style={{ color: colors.textMuted, marginTop: 10 }}>Loading notifications…</Text></View>
        ) : loadFailed ? (
          <View style={styles.stateBox}><Text style={[styles.emptyTitle, { color: colors.text }]}>Notifications unavailable</Text><Text style={{ color: colors.textMuted, textAlign: "center" }}>Check your connection and try again.</Text></View>
        ) : items.length === 0 ? (
          <View style={styles.stateBox}><CheckCircle2 size={27} color={colors.success} /><Text style={[styles.emptyTitle, { color: colors.text }]}>You are all caught up</Text><Text style={{ color: colors.textMuted, textAlign: "center" }}>New class, booking, and account updates will appear here.</Text></View>
        ) : items.map((item, index) => (
          <Pressable
            accessibilityRole="button"
            key={item.id}
            onPress={() => void markRead(item)}
            style={({ pressed }) => [
              styles.notification,
              { backgroundColor: item.is_read ? colors.surface : `${colors.secondary}0B`, borderBottomColor: colors.border, borderBottomWidth: index === items.length - 1 ? 0 : StyleSheet.hairlineWidth, opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <View style={[styles.unreadIndicator, { backgroundColor: item.is_read ? "transparent" : colors.secondary }]} />
            <View style={{ flex: 1 }}>
              <View style={styles.notificationHeading}>
                <Text style={[styles.notificationTitle, { color: colors.text }]}>{item.title || "MENTORA Update"}</Text>
                {!item.is_read && <Text style={[styles.newLabel, { color: colors.secondary }]}>NEW</Text>}
              </View>
              {!!item.body && <Text style={[styles.body, { color: colors.textMuted }]}>{item.body}</Text>}
              <Text style={[styles.date, { color: colors.textMuted }]}>{displayDate(item.created_at)}</Text>
            </View>
          </Pressable>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 14 },
  headingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontSize: 24, fontWeight: "900" },
  subtitle: { fontSize: 12, marginTop: 3 },
  markAll: { borderRadius: 11, paddingHorizontal: 10, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 6 },
  stateBox: { minHeight: 150, padding: 20, alignItems: "center", justifyContent: "center", gap: 7 },
  emptyTitle: { fontSize: 15, fontWeight: "800" },
  notification: { paddingHorizontal: 13, paddingVertical: 14, flexDirection: "row", alignItems: "flex-start", gap: 10 },
  unreadIndicator: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  notificationHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  notificationTitle: { fontSize: 14, fontWeight: "800", flex: 1 },
  newLabel: { fontSize: 9, fontWeight: "900", letterSpacing: 0.5 },
  body: { fontSize: 13, lineHeight: 19, marginTop: 5 },
  date: { fontSize: 10, marginTop: 7 },
});

