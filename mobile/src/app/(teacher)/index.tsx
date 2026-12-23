import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { doc, getDoc } from "firebase/firestore";
import {
  callMentoraApi,
  COLLECTIONS,
  fetchCollectionFiltered,
  fetchDocsMap,
  firestoreDb,
} from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, EmptyBox, PrimaryButton, StatusPill } from "@/components/MentoraUI";

interface TeacherSummary {
  headline: string;
  bio: string;
  primary_qualification: string;
  verification_status: string;
  rejection_reason: string | null;
  rating_avg: number;
  total_sessions: number;
}

interface BookingReq {
  id: string;
  start_at: string;
  duration_minutes: number;
  teacher_net_amount: number;
  status: string;
  subjects?: { name: string } | null;
  student?: { full_name: string } | null;
}

export default function TeacherHomeTab() {
  const { profile } = useAuth();
  const { colors } = useMentoraTheme();
  const [tp, setTp] = useState<TeacherSummary | null>(null);
  const [bookings, setBookings] = useState<BookingReq[]>([]);
  const [netEarned, setNetEarned] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const [resubHeadline, setResubHeadline] = useState("");
  const [resubQualification, setResubQualification] = useState("");
  const [resubBio, setResubBio] = useState("");
  const [resubmitting, setResubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!profile) return;
    setRefreshing(true);
    try {
      const [tpSnap, rawB, pays] = await Promise.all([
        getDoc(doc(firestoreDb, COLLECTIONS.TEACHER_PROFILES, profile.id)),
        fetchCollectionFiltered<BookingReq & { subject_id?: string; student_id?: string }>(
          COLLECTIONS.BOOKINGS,
          "teacher_id",
          profile.id
        ),
        fetchCollectionFiltered<{ id: string; teacher_payout: number; status: string }>(
          COLLECTIONS.PAYMENTS,
          "teacher_id",
          profile.id
        ),
      ]);

      if (tpSnap.exists()) {
        const summary = tpSnap.data() as TeacherSummary;
        setTp(summary);
        setResubHeadline(summary.headline || "");
        setResubQualification(summary.primary_qualification || "");
        setResubBio(summary.bio || "");
      }

      const [subMap, profMap] = await Promise.all([
        fetchDocsMap<{ id: string; name: string }>(COLLECTIONS.SUBJECTS, rawB.map((x) => x.subject_id)),
        fetchDocsMap<{ id: string; full_name: string }>(COLLECTIONS.PROFILES, rawB.map((x) => x.student_id)),
      ]);
      setBookings(
        rawB
          .map((x) => ({
            ...x,
            subjects: x.subject_id ? subMap[x.subject_id] ?? null : null,
            student: x.student_id ? profMap[x.student_id] ?? null : null,
          }))
          .sort((a, b) => (a.start_at > b.start_at ? 1 : -1))
      );

      setNetEarned(
        pays
          .filter((p) => p.status === "paid")
          .reduce((s, r) => s + Number(r.teacher_payout), 0)
      );
    } finally {
      setRefreshing(false);
    }
  }, [profile]);

  useEffect(() => {
    load();
  }, [load]);

  const resubmit = async () => {
    if (resubBio.trim().length < 20) {
      Alert.alert("Update Needed", "Please provide a professional biography of at least 20 characters.");
      return;
    }
    setResubmitting(true);
    const res = await callMentoraApi("/api/teacher/resubmit", {
      method: "POST",
      body: JSON.stringify({
        headline: resubHeadline.trim(),
        bio: resubBio.trim(),
        qualification: resubQualification.trim(),
      }),
    });
    setResubmitting(false);
    if (!res.ok) {
      Alert.alert("Resubmission Failed", res.data.error || "Could not resubmit");
    } else {
      Alert.alert("Resubmitted", "Your teacher profile has been resubmitted for Admin verification.");
      load();
    }
  };

  const respond = async (bookingId: string, action: "confirm" | "reject") => {
    const res = await callMentoraApi(`/api/bookings/${bookingId}`, {
      method: "PATCH",
      body: JSON.stringify({
        action,
        note: action === "confirm" ? "Confirmed from Expo Go" : "Unavailable",
      }),
    });
    if (!res.ok) Alert.alert("Error", res.data.error || "Action failed");
    else {
      Alert.alert(action === "confirm" ? "Confirmed!" : "Declined", "Student has been notified.");
      load();
    }
  };

  const pending = bookings.filter((b) => ["pending", "rescheduled"].includes(b.status));

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: "800", flex: 1 }}>Educator Workspace</Text>
        <StatusPill status={tp?.verification_status || "pending"} />
      </View>

      {tp?.verification_status === "rejected" ? (
        <Card style={{ borderColor: colors.error, borderWidth: 1.5, gap: 10 }}>
          <Text style={{ color: colors.error, fontWeight: "800", fontSize: 15 }}>
            Application Returned — Action Required
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>
            Reason: {tp.rejection_reason || "Please update your teaching profile and credentials, then resubmit."}
          </Text>
          <TextInput
            value={resubHeadline}
            onChangeText={setResubHeadline}
            placeholder="Teaching headline"
            placeholderTextColor={colors.textMuted}
            style={[styles.resubInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceVariant }]}
          />
          <TextInput
            value={resubQualification}
            onChangeText={setResubQualification}
            placeholder="Highest qualification"
            placeholderTextColor={colors.textMuted}
            style={[styles.resubInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceVariant }]}
          />
          <TextInput
            value={resubBio}
            onChangeText={setResubBio}
            placeholder="Updated professional biography"
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.resubInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceVariant, minHeight: 74, textAlignVertical: "top" }]}
          />
          <PrimaryButton title="Resubmit for Verification" onPress={resubmit} loading={resubmitting} />
        </Card>
      ) : tp && tp.verification_status !== "approved" ? (
        <Card style={{ borderColor: colors.warning, borderWidth: 1, gap: 6 }}>
          <Text style={{ color: colors.warning, fontWeight: "800", fontSize: 14 }}>
            Pending Verification ({tp.verification_status})
          </Text>
          <Text style={{ color: colors.success, fontSize: 12, fontWeight: "700" }}>
            1. Profile &amp; Credentials Submitted ✓
          </Text>
          <Text style={{ color: colors.text, fontSize: 12, fontWeight: "600" }}>
            2. Admin Verification Review (In Progress)
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            3. Public Discovery &amp; Paid Bookings (Unlocked upon approval)
          </Text>
        </Card>
      ) : null}

      <View style={styles.kpiRow}>
        <Card style={{ flex: 1 }}>
          <Text style={[styles.kpiVal, { color: colors.warning }]}>{pending.length}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>Pending Requests</Text>
        </Card>
        <Card style={{ flex: 1 }}>
          <Text style={[styles.kpiVal, { color: colors.success }]}>₹{netEarned.toFixed(0)}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>Net Earnings</Text>
        </Card>
      </View>

      <Text style={[styles.section, { color: colors.text }]}>Incoming Booking Requests</Text>
      {pending.length === 0 ? (
        <EmptyBox title="No pending requests" subtitle="New student booking requests appear here for instant confirmation." />
      ) : (
        pending.map((b) => (
          <Card key={b.id}>
            <Text style={{ color: colors.text, fontWeight: "800", fontSize: 15 }}>
              {b.student?.full_name || "Student"} — {b.subjects?.name}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12, marginVertical: 6 }}>
              {new Date(b.start_at).toLocaleString()} ({b.duration_minutes}m) • Net ₹{Number(b.teacher_net_amount).toFixed(2)}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <PrimaryButton title="Accept" onPress={() => respond(b.id, "confirm")} variant="success" style={{ flex: 1 }} />
              <PrimaryButton title="Reject" onPress={() => respond(b.id, "reject")} variant="outline" style={{ flex: 1 }} />
            </View>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 14 },
  kpiRow: { flexDirection: "row", gap: 10 },
  kpiVal: { fontSize: 24, fontWeight: "800" },
  section: { fontSize: 17, fontWeight: "800" },
  resubInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
});
