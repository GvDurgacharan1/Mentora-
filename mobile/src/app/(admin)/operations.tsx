import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { callMentoraApi, COLLECTIONS, fetchCollectionFiltered } from "@/lib/firebase";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, PrimaryButton, StatusPill } from "@/components/MentoraUI";

export default function AdminOperationsTab() {
  const { colors } = useMentoraTheme();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Mathematics");
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string; category: string; is_active: boolean }>>([]);
  const [refunds, setRefunds] = useState<Array<{ id: string; payment_id: string; amount: number; reason: string; status: string }>>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [s, r] = await Promise.all([
        fetchCollectionFiltered<{ id: string; name: string; category: string; is_active: boolean; display_order?: number }>(
          COLLECTIONS.SUBJECTS
        ),
        fetchCollectionFiltered<{ id: string; payment_id: string; amount: number; reason: string; status: string; created_at?: string }>(
          COLLECTIONS.REFUNDS
        ),
      ]);
      setSubjects(s.sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0)));
      setRefunds(r.sort((a, b) => ((a.created_at || "") < (b.created_at || "") ? 1 : -1)));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addSubject = async () => {
    if (!name.trim()) return;
    const res = await callMentoraApi("/api/admin/subjects", {
      method: "POST",
      body: JSON.stringify({ name: name.trim(), category }),
    });
    if (!res.ok) Alert.alert("Error", res.data.error || "Failed to add subject");
    else {
      setName("");
      load();
    }
  };

  const toggleSubjectArchive = async (s: { id: string; is_active: boolean }) => {
    const res = await callMentoraApi("/api/admin/subjects", {
      method: "PATCH",
      body: JSON.stringify({ id: s.id, isActive: !s.is_active }),
    });
    if (!res.ok) Alert.alert("Error", res.data.error || "Failed to update subject");
    else load();
  };

  const processRefund = async (rId: string, approve: boolean) => {
    const res = await callMentoraApi("/api/admin/operations", {
      method: "POST",
      body: JSON.stringify({ action: "refund_process", refundId: rId, approve }),
    });
    if (!res.ok) Alert.alert("Refund Error", res.data.error || "Could not process refund");
    else {
      Alert.alert("Updated", approve ? "Refund approved." : "Refund rejected.");
      load();
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 14 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Card>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800", marginBottom: 10 }}>
          Create Academic Subject
        </Text>
        <TextInput value={name} onChangeText={setName} placeholder="Subject Name" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <TextInput value={category} onChangeText={setCategory} placeholder="Category" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <PrimaryButton title="Add Subject" onPress={addSubject} />
      </Card>

      <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800" }}>Subjects ({subjects.length})</Text>
      {subjects.map((s) => (
        <Card key={s.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <View>
              <Text style={{ color: colors.text, fontWeight: "700" }}>{s.name}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>{s.category}</Text>
            </View>
            <StatusPill status={s.is_active ? "active" : "suspended"} />
          </View>
          <PrimaryButton
            title={s.is_active ? "Archive Subject" : "Restore Subject"}
            onPress={() => toggleSubjectArchive(s)}
            variant="outline"
          />
        </Card>
      ))}

      <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800" }}>Refund Queue ({refunds.length})</Text>
      {refunds.map((r) => (
        <Card key={r.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: colors.text, fontWeight: "700" }}>
              ₹{Number(r.amount).toFixed(2)} — {r.reason}
            </Text>
            <StatusPill status={r.status} />
          </View>
          {r.status === "pending" && (
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
              <PrimaryButton title="Approve" onPress={() => processRefund(r.id, true)} variant="success" style={{ flex: 1 }} />
              <PrimaryButton title="Reject" onPress={() => processRefund(r.id, false)} variant="danger" style={{ flex: 1 }} />
            </View>
          )}
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, height: 46, fontSize: 14, marginBottom: 10 },
});
