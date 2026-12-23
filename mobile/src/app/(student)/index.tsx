import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { callMentoraApi, COLLECTIONS, fetchDocsMap, firestoreDb } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, EmptyBox, PrimaryButton, StatusPill } from "@/components/MentoraUI";
import { PdfExportButton } from "@/components/PdfExportButton";

interface BookingRow {
  id: string;
  start_at: string;
  duration_minutes: number;
  status: string;
  total_amount: number;
  subjects?: { name: string } | null;
  teacher?: { full_name: string } | null;
}

export default function StudentHomeTab() {
  const { profile, user } = useAuth();
  const { colors } = useMentoraTheme();
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [progress, setProgress] = useState<{ total_sessions_completed: number; total_learning_minutes: number; streak_days: number } | null>(null);
  const [announcements, setAnnouncements] = useState<Array<{ id: string; title: string; body: string }>>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!profile) return;
    setRefreshing(true);
    try {
      const [bSnap, spSnap, annSnap, metricsResponse] = await Promise.all([
        getDocs(query(collection(firestoreDb, COLLECTIONS.BOOKINGS), where("student_id", "==", profile.id))),
        getDoc(doc(firestoreDb, COLLECTIONS.STUDENT_PROFILES, profile.id)),
        getDocs(query(collection(firestoreDb, COLLECTIONS.ANNOUNCEMENTS), where("is_published", "==", true))),
        callMentoraApi<{
          completedSessions?: number;
          totalLearningMinutes?: number;
        }>("/api/student/learning-metrics", {}, user).catch(() => null),
      ]);

      const rawB = bSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as BookingRow & {
        subject_id?: string;
        teacher_id?: string;
      });
      const [subMap, profMap] = await Promise.all([
        fetchDocsMap<{ id: string; name: string }>(COLLECTIONS.SUBJECTS, rawB.map((x) => x.subject_id)),
        fetchDocsMap<{ id: string; full_name: string }>(COLLECTIONS.PROFILES, rawB.map((x) => x.teacher_id)),
      ]);
      const hydrated = rawB
        .map((x) => ({
          ...x,
          subjects: x.subject_id ? subMap[x.subject_id] ?? null : null,
          teacher: x.teacher_id ? profMap[x.teacher_id] ?? null : null,
        }))
        .sort((a, b) => (a.start_at > b.start_at ? 1 : -1));
      setBookings(hydrated);

      if (spSnap.exists()) {
        const studentProfile = spSnap.data() as { streak_days?: number };
        setProgress({
          total_sessions_completed: metricsResponse?.ok ? Number(metricsResponse.data.completedSessions || 0) : 0,
          total_learning_minutes: metricsResponse?.ok ? Number(metricsResponse.data.totalLearningMinutes || 0) : 0,
          streak_days: Number(studentProfile.streak_days || 0),
        });
      } else {
        setProgress({
          total_sessions_completed: metricsResponse?.ok ? Number(metricsResponse.data.completedSessions || 0) : 0,
          total_learning_minutes: metricsResponse?.ok ? Number(metricsResponse.data.totalLearningMinutes || 0) : 0,
          streak_days: 0,
        });
      }

      const anns = annSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as { id: string; title: string; body: string; target_role?: string })
        .filter((a) => !a.target_role || ["all", "student"].includes(a.target_role))
        .slice(0, 2);
      setAnnouncements(anns);
    } finally {
      setRefreshing(false);
    }
  }, [profile]);

  useEffect(() => {
    load();
  }, [load]);

  const upcoming = bookings.filter((b) => ["pending", "confirmed", "rescheduled"].includes(b.status));

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Text style={{ color: colors.text, fontSize: 22, fontWeight: "800" }}>
        Welcome, {profile?.full_name || "Learner"}
      </Text>

      <View style={styles.kpiGrid}>
        <Card style={styles.kpiCard}>
          <Text style={[styles.kpiVal, { color: colors.secondary }]}>{upcoming.length}</Text>
          <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Upcoming Sessions</Text>
        </Card>
        <Card style={styles.kpiCard}>
          <Text style={[styles.kpiVal, { color: colors.success }]}>{progress?.total_sessions_completed ?? 0}</Text>
          <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Completed</Text>
        </Card>
        <Card style={styles.kpiCard}>
          <Text style={[styles.kpiVal, { color: colors.purple }]}>{((progress?.total_learning_minutes ?? 0) / 60).toFixed(1)}h</Text>
          <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Learning Hours</Text>
        </Card>
        <Card style={styles.kpiCard}>
          <Text style={[styles.kpiVal, { color: colors.cyan }]}>{progress?.streak_days ?? 0}d</Text>
          <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Study Streak</Text>
        </Card>
      </View>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <PrimaryButton title="Find Teachers" onPress={() => router.push("/(student)/explore")} style={{ flex: 1 }} />
        <PrimaryButton title="My Classes" onPress={() => router.push("/(student)/schedule")} variant="outline" style={{ flex: 1 }} />
      </View>
      <PdfExportButton type="student-summary" label="Export Student Summary PDF" />
      <PrimaryButton title="✨ Open MENTORA AI Assistant" onPress={() => router.push("/(student)/ai")} variant="outline" />

      {announcements.map((a) => (
        <Card key={a.id} style={{ backgroundColor: `${colors.secondary}12` }}>
          <Text style={{ color: colors.secondary, fontWeight: "800", fontSize: 13 }}>{a.title}</Text>
          <Text style={{ color: colors.text, fontSize: 12, marginTop: 4 }}>{a.body}</Text>
        </Card>
      ))}

      <Text style={[styles.section, { color: colors.text }]}>Upcoming Bookings</Text>
      {upcoming.length === 0 ? (
        <EmptyBox title="No upcoming sessions" subtitle="Tap Find Teachers to explore verified educators and book a slot." />
      ) : (
        upcoming.slice(0, 5).map((b) => (
          <Card key={b.id}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ color: colors.text, fontWeight: "700", fontSize: 15 }}>{b.subjects?.name || "Session"}</Text>
              <StatusPill status={b.status} />
            </View>
            <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 4 }}>
              with {b.teacher?.full_name || "Educator"} • {new Date(b.start_at).toLocaleString()}
            </Text>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 14 },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  kpiCard: { width: "48%" },
  kpiVal: { fontSize: 24, fontWeight: "800" },
  kpiLabel: { fontSize: 12, marginTop: 2 },
  section: { fontSize: 17, fontWeight: "800", marginTop: 4 },
});
