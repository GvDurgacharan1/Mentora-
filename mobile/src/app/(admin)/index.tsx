import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { callMentoraApi } from "@/lib/firebase";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { useAuth } from "@/context/AuthContext";
import { Card } from "@/components/MentoraUI";

export default function AdminAnalyticsTab() {
  const { user } = useAuth();
  const { colors } = useMentoraTheme();
  const [stats, setStats] = useState({
    students: 0,
    teachers: 0,
    activeUsers: 0,
    pendingTeachers: 0,
    verifiedTeachers: 0,
    totalBookings: 0,
    completedBookings: 0,
    cancelledBookings: 0,
    gross: 0,
    pendingPayouts: 0,
  });
  const [logs, setLogs] = useState<Array<{ id: string; action: string; entity_type: string; actor_role: string | null }>>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const [reportResponse, auditResponse] = await Promise.all([
        callMentoraApi<{ stats?: Record<string, number>; error?: string }>("/api/admin/mobile-data?view=reports", {}, user),
        callMentoraApi<{ items?: Array<{ id: string; action: string; entity_type: string; actor_role: string | null }>; error?: string }>("/api/admin/mobile-data?view=audit", {}, user),
      ]);
      if (!reportResponse.ok) throw new Error(reportResponse.data.error || "Could not load admin reports.");
      if (!auditResponse.ok) throw new Error(auditResponse.data.error || "Could not load audit activity.");
      const report = reportResponse.data.stats || {};
      setStats({
        students: report.students || 0,
        teachers: report.teachers || 0,
        activeUsers: report.activeUsers || 0,
        pendingTeachers: report.pendingTeachers || 0,
        verifiedTeachers: report.verifiedTeachers || 0,
        totalBookings: report.bookings || 0,
        completedBookings: report.completedBookings || 0,
        cancelledBookings: report.cancelledBookings || 0,
        gross: report.grossPaid || 0,
        pendingPayouts: report.pendingPayouts || 0,
      });
      setLogs((auditResponse.data.items || []).slice(0, 12));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load admin dashboard.");
    } finally {
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const metrics = [
    { label: "Total Students", val: String(stats.students), color: colors.secondary },
    { label: "Total Teachers", val: String(stats.teachers), color: colors.primary },
    { label: "Pending Verify", val: String(stats.pendingTeachers), color: colors.warning },
    { label: "Verified Teachers", val: String(stats.verifiedTeachers), color: colors.success },
    { label: "Active Users", val: String(stats.activeUsers), color: colors.secondary },
    { label: "Total Bookings", val: String(stats.totalBookings), color: colors.purple },
    { label: "Completed", val: String(stats.completedBookings), color: colors.success },
    { label: "Cancelled", val: String(stats.cancelledBookings), color: colors.error },
    { label: "Gross Revenue", val: `₹${stats.gross.toFixed(0)}`, color: colors.success },
    { label: "Pending Payouts", val: `₹${stats.pendingPayouts.toFixed(0)}`, color: colors.purple },
  ];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Text style={{ color: colors.text, fontSize: 22, fontWeight: "800" }}>Admin Command Center</Text>
      {loadError ? <Card><Text style={{ color: colors.error }}>{loadError}</Text></Card> : null}
      <View style={styles.grid}>
        {metrics.map((m) => (
          <Card key={m.label} style={styles.kpi}>
            <Text style={[styles.val, { color: m.color }]}>{m.val}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>{m.label}</Text>
          </Card>
        ))}
      </View>

      <Text style={[styles.sec, { color: colors.text }]}>Recent Activities &amp; Audit Logs</Text>
      {logs.map((l) => (
        <Card key={l.id}>
          <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>{l.action}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            {l.entity_type} • {l.actor_role || "system"}
          </Text>
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 14 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  kpi: { width: "48%" },
  val: { fontSize: 22, fontWeight: "800" },
  sec: { fontSize: 17, fontWeight: "800" },
});
