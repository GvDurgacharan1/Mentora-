import React, { useCallback, useEffect, useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as WebBrowser from "expo-web-browser";
import { doc, setDoc } from "firebase/firestore";
import {
  callMentoraApi,
  COLLECTIONS,
  fetchCollectionFiltered,
  firestoreDb,
  uploadBlobToStorage,
  webApiBaseUrl,
} from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, EmptyBox, PrimaryButton, StatusPill } from "@/components/MentoraUI";

interface TeacherClassRow {
  id: string;
  title: string;
  meeting_url: string;
  scheduled_start: string;
  status: string;
  room_code: string;
  group_session_id?: string | null;
  group_student_count?: number;
  session_summary?: string;
}

export default function TeacherClassesTab() {
  const { profile } = useAuth();
  const { colors } = useMentoraTheme();
  const [classes, setClasses] = useState<TeacherClassRow[]>([]);
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string }>>([]);
  const [matTitle, setMatTitle] = useState("");
  const [assignTitle, setAssignTitle] = useState("");
  const [assignInstructions, setAssignInstructions] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [endingClass, setEndingClass] = useState<TeacherClassRow | null>(null);
  const [attendanceStatus, setAttendanceStatus] = useState<"present" | "late" | "absent" | "excused">("present");
  const [sessionNotes, setSessionNotes] = useState("");

  const load = useCallback(async () => {
    if (!profile) return;
    setRefreshing(true);
    try {
      const [c, s] = await Promise.all([
        fetchCollectionFiltered<TeacherClassRow>(COLLECTIONS.CLASSES, "teacher_id", profile.id),
        fetchCollectionFiltered<{ id: string; name: string; is_active?: boolean; display_order?: number }>(
          COLLECTIONS.SUBJECTS,
          "is_active",
          true
        ),
      ]);
      const grouped = new Map<string, TeacherClassRow & { group_student_count: number }>();
      for (const cls of c) {
        const key = cls.group_session_id || cls.id;
        const existing = grouped.get(key);
        if (existing) existing.group_student_count += 1;
        else grouped.set(key, { ...cls, group_student_count: 1 });
      }
      setClasses([...grouped.values()].sort((a, b) => (a.scheduled_start < b.scheduled_start ? 1 : -1)));
      setSubjects(
        s.sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0)).slice(0, 10)
      );
    } finally {
      setRefreshing(false);
    }
  }, [profile]);

  useEffect(() => {
    load();
  }, [load]);

  const startLiveClass = async (cls: TeacherClassRow) => {
    const access = await callMentoraApi<{
      accessToken?: string;
      waitingForTeacher?: boolean;
      error?: string;
    }>(`/api/classes/${cls.id}/access`);
    if (!access.ok || !access.data.accessToken) {
      Alert.alert("Classroom unavailable", access.data.error || "Could not verify your class access.");
      return;
    }
    const roomUrl = `${webApiBaseUrl}/mobile-classroom/${cls.id}?uid=${encodeURIComponent(profile?.id || "")}&token=${encodeURIComponent(access.data.accessToken)}`;
    await WebBrowser.openBrowserAsync(roomUrl);
    load();
  };

  const completeClass = async () => {
    if (!endingClass) return;
    const res = await callMentoraApi(`/api/classes/${endingClass.id}/complete`, {
      method: "POST",
      body: JSON.stringify({
        sessionSummary: sessionNotes.trim() || "Session completed via MENTORA Expo Go",
        attendanceStatus,
      }),
    });
    if (!res.ok) Alert.alert("Error", res.data.error || "Could not complete class");
    else {
      setEndingClass(null);
      setSessionNotes("");
      Alert.alert("Completed", `Class ended and attendance marked (${attendanceStatus}).`);
      load();
    }
  };

  const uploadMaterial = async () => {
    if (!profile || !subjects[0]) return;
    const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    try {
      const path = `learning-materials/${profile.id}/${Date.now()}_${asset.name.replace(/\s+/g, "_")}`;
      await uploadBlobToStorage(path, asset.uri, asset.mimeType || "application/pdf");
      const matId = `mat_${Date.now()}`;
      await setDoc(doc(firestoreDb, COLLECTIONS.LEARNING_MATERIALS, matId), {
        id: matId,
        teacher_id: profile.id,
        subject_id: subjects[0].id,
        booking_id: null,
        title: matTitle.trim() || asset.name,
        description: "",
        file_path: path,
        file_name: asset.name,
        file_type: asset.mimeType || "application/pdf",
        file_size_bytes: asset.size || 0,
        visibility: "enrolled_students",
        download_count: 0,
        created_at: new Date().toISOString(),
      });
      setMatTitle("");
      Alert.alert("Uploaded", "Learning material shared with enrolled students.");
    } catch (err) {
      Alert.alert("Upload Error", err instanceof Error ? err.message : "Upload failed");
    }
  };

  const publishAssignment = async () => {
    if (!profile || !subjects[0] || !assignTitle.trim()) return;
    const due = new Date(Date.now() + 7 * 86_400_000).toISOString();
    try {
      const assignId = `assign_${Date.now()}`;
      await setDoc(doc(firestoreDb, COLLECTIONS.ASSIGNMENTS, assignId), {
        id: assignId,
        teacher_id: profile.id,
        student_id: null,
        subject_id: subjects[0].id,
        title: assignTitle.trim(),
        instructions: assignInstructions.trim() || "Complete and upload solution",
        due_at: due,
        max_score: 100,
        status: "published",
        created_at: new Date().toISOString(),
      });
      setAssignTitle("");
      setAssignInstructions("");
      Alert.alert("Published", "Assignment published & students notified.");
    } catch (err) {
      Alert.alert("Error", err instanceof Error ? err.message : "Could not publish assignment");
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 14 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Text style={[styles.heading, { color: colors.text }]}>Live Classes &amp; Management</Text>
      {classes.length === 0 ? (
        <EmptyBox title="No scheduled classes" subtitle="Confirm student requests to generate live classrooms." />
      ) : (
        classes.map((cls) => (
          <Card key={cls.id}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ color: colors.text, fontWeight: "700", fontSize: 15, flex: 1 }}>{cls.title}</Text>
              <StatusPill status={cls.status} />
            </View>
            <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
              {cls.group_session_id ? `Group class • ${cls.group_student_count || 1} students • ` : ""}
              Room: {cls.room_code} • {new Date(cls.scheduled_start).toLocaleString()}
            </Text>
            {cls.session_summary ? (
              <Text style={{ color: colors.secondary, fontSize: 12, marginTop: 4 }}>Notes: {cls.session_summary}</Text>
            ) : null}
            <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
              {cls.status !== "ended" && cls.status !== "cancelled" && (
                <>
                  <PrimaryButton
                    title={cls.status === "live" ? "Rejoin Group Class" : "Start Group Class"}
                    onPress={() => startLiveClass(cls)}
                    style={{ flex: 1 }}
                  />
                  <PrimaryButton
                    title="End & Grade"
                    onPress={() => {
                      setEndingClass(cls);
                      setSessionNotes(cls.session_summary || "");
                    }}
                    variant="success"
                    style={{ flex: 1 }}
                  />
                </>
              )}
            </View>
          </Card>
        ))
      )}

      <Card>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Upload Learning Material</Text>
        <TextInput value={matTitle} onChangeText={setMatTitle} placeholder="Material Title" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <PrimaryButton title="Pick File & Upload" onPress={uploadMaterial} variant="outline" />
      </Card>

      <Card>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Publish Assignment</Text>
        <TextInput value={assignTitle} onChangeText={setAssignTitle} placeholder="Assignment Title" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <TextInput value={assignInstructions} onChangeText={setAssignInstructions} placeholder="Instructions..." placeholderTextColor={colors.textMuted} multiline style={[styles.input, { color: colors.text, borderColor: colors.border, height: 68 }]} />
        <PrimaryButton title="Publish Assignment" onPress={publishAssignment} />
      </Card>

      <Modal visible={Boolean(endingClass)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.text, fontSize: 17, fontWeight: "800" }}>End Class &amp; Record Attendance</Text>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {(["present", "late", "absent", "excused"] as const).map((att) => (
                <PrimaryButton
                  key={att}
                  title={att}
                  onPress={() => setAttendanceStatus(att)}
                  variant={attendanceStatus === att ? "primary" : "outline"}
                  style={{ flex: 1, paddingVertical: 8 }}
                />
              ))}
            </View>
            <TextInput
              value={sessionNotes}
              onChangeText={setSessionNotes}
              placeholder="Session summary & homework feedback..."
              placeholderTextColor={colors.textMuted}
              multiline
              style={[styles.input, { color: colors.text, borderColor: colors.border, height: 84, textAlignVertical: "top" }]}
            />
            <PrimaryButton title="Complete Class & Save Attendance" onPress={completeClass} variant="success" />
            <PrimaryButton title="Cancel" onPress={() => setEndingClass(null)} variant="outline" />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 20, fontWeight: "800" },
  cardTitle: { fontSize: 15, fontWeight: "800", marginBottom: 10 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 10 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(7,11,20,0.65)", justifyContent: "flex-end" },
  modalCard: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12 },
});
