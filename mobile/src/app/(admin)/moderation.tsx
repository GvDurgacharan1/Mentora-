import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { callMentoraApi, COLLECTIONS, fetchCollectionFiltered } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, PrimaryButton, StatusPill } from "@/components/MentoraUI";

export default function AdminModerationTab() {
  const { profile } = useAuth();
  const { colors } = useMentoraTheme();
  const [complaints, setComplaints] = useState<Array<{ id: string; subject: string; description: string; status: string }>>([]);
  const [reviews, setReviews] = useState<Array<{ id: string; rating: number; comment: string; is_hidden: boolean }>>([]);
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [cData, rData] = await Promise.all([
        fetchCollectionFiltered<{ id: string; subject: string; description: string; status: string; created_at?: string }>(
          COLLECTIONS.COMPLAINTS
        ),
        fetchCollectionFiltered<{ id: string; rating: number; comment: string; is_hidden: boolean; created_at?: string }>(
          COLLECTIONS.REVIEWS
        ),
      ]);
      setComplaints(cData.sort((a, b) => ((a.created_at || "") < (b.created_at || "") ? 1 : -1)));
      setReviews(
        rData.sort((a, b) => ((a.created_at || "") < (b.created_at || "") ? 1 : -1)).slice(0, 20)
      );
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const resolveComplaint = async (id: string) => {
    const res = await callMentoraApi("/api/admin/operations", {
      method: "POST",
      body: JSON.stringify({
        action: "complaint_update",
        complaintId: id,
        status: "resolved",
        resolutionNotes: "Resolved via mobile admin",
      }),
    });
    if (!res.ok) Alert.alert("Error", res.data.error || "Could not update complaint");
    else load();
  };

  const toggleReviewHidden = async (id: string, currentlyHidden: boolean) => {
    const res = await callMentoraApi("/api/admin/operations", {
      method: "POST",
      body: JSON.stringify({
        action: "review_moderate",
        reviewId: id,
        isHidden: !currentlyHidden,
      }),
    });
    if (!res.ok) Alert.alert("Error", res.data.error || "Could not update review");
    else load();
  };

  const sendAnnouncement = async () => {
    if (!annTitle.trim() || !annBody.trim()) return;
    const res = await callMentoraApi("/api/admin/operations", {
      method: "POST",
      body: JSON.stringify({
        action: "announcement_create",
        title: annTitle.trim(),
        body: annBody.trim(),
        targetRole: "all",
        isPublished: true,
      }),
    });
    if (!res.ok) Alert.alert("Error", res.data.error || "Could not publish announcement");
    else {
      setAnnTitle("");
      setAnnBody("");
      Alert.alert("Published", "Announcement broadcast to all users.");
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 14 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Card>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800", marginBottom: 10 }}>Send Announcement</Text>
        <TextInput value={annTitle} onChangeText={setAnnTitle} placeholder="Announcement Title" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <TextInput value={annBody} onChangeText={setAnnBody} placeholder="Message..." placeholderTextColor={colors.textMuted} multiline style={[styles.input, { color: colors.text, borderColor: colors.border, height: 70 }]} />
        <PrimaryButton title="Broadcast Announcement" onPress={sendAnnouncement} />
      </Card>

      <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800" }}>Complaints ({complaints.length})</Text>
      {complaints.map((c) => (
        <Card key={c.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: colors.text, fontWeight: "700" }}>{c.subject}</Text>
            <StatusPill status={c.status} />
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 12, marginVertical: 6 }}>{c.description}</Text>
          {c.status !== "resolved" && (
            <PrimaryButton title="Mark Resolved" onPress={() => resolveComplaint(c.id)} variant="success" />
          )}
        </Card>
      ))}

      <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800" }}>Review Moderation ({reviews.length})</Text>
      {reviews.map((r) => (
        <Card key={r.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: colors.text, fontWeight: "700" }}>{r.rating}★ Rating</Text>
            <StatusPill status={r.is_hidden ? "suspended" : "active"} />
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 12, marginVertical: 6 }}>{r.comment}</Text>
          <PrimaryButton
            title={r.is_hidden ? "Restore Review" : "Hide Review"}
            onPress={() => toggleReviewHidden(r.id, r.is_hidden)}
            variant={r.is_hidden ? "success" : "danger"}
          />
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 10 },
});
