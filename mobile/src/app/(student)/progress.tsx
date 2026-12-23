import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from "react-native";
import { callMentoraApi } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, EmptyBox } from "@/components/MentoraUI";
import { PdfExportButton } from "@/components/PdfExportButton";

interface LearningMetrics {
  completedSessions: number;
  totalLearningMinutes: number;
  attendanceRate: number;
}

export default function StudentProgressScreen() {
  const { user } = useAuth();
  const { colors } = useMentoraTheme();
  const [metrics, setMetrics] = useState<LearningMetrics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const response = await callMentoraApi<LearningMetrics & { error?: string }>(
        "/api/student/learning-metrics",
        {},
        user
      );
      if (!response.ok) throw new Error(response.data.error || "Could not load learning progress.");
      setMetrics(response.data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load learning progress.");
    } finally {
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Text style={{ color: colors.text, fontSize: 22, fontWeight: "900" }}>Learning Progress</Text>
      <Text style={{ color: colors.textMuted, fontSize: 13 }}>
        Learning time includes attended classes only and uses recorded class start and end times.
      </Text>
      {error ? <EmptyBox title="Progress unavailable" subtitle={error} /> : null}
      {!metrics && !error ? <Card><View style={{ minHeight: 80, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={colors.secondary} /></View></Card> : null}
      {metrics ? (
        <>
          <Card>
            <Text style={{ color: colors.secondary, fontSize: 30, fontWeight: "900" }}>{metrics.completedSessions}</Text>
            <Text style={{ color: colors.textMuted }}>Attended sessions</Text>
          </Card>
          <Card>
            <Text style={{ color: colors.success, fontSize: 30, fontWeight: "900" }}>
              {(metrics.totalLearningMinutes / 60).toFixed(1)}h
            </Text>
            <Text style={{ color: colors.textMuted }}>Verified learning time ({metrics.totalLearningMinutes} minutes)</Text>
          </Card>
          <Card>
            <Text style={{ color: colors.purple, fontSize: 30, fontWeight: "900" }}>{metrics.attendanceRate}%</Text>
            <Text style={{ color: colors.textMuted }}>Attendance rate</Text>
          </Card>
          <PdfExportButton type="student-summary" label="Export Learning Summary PDF" />
        </>
      ) : null}
    </ScrollView>
  );
}
