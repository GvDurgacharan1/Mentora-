import React, { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { doc, setDoc } from "firebase/firestore";
import {
  COLLECTIONS,
  fetchCollectionFiltered,
  firestoreDb,
  uploadBlobToStorage,
} from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, PrimaryButton, StatusPill } from "@/components/MentoraUI";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function TeacherSetupTab() {
  const { profile } = useAuth();
  const { colors } = useMentoraTheme();
  const [subTab, setSubTab] = useState<"availability" | "subjects" | "verify">("availability");

  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [blockMode, setBlockMode] = useState(false);
  const [groupSession, setGroupSession] = useState(false);
  const [groupCapacity, setGroupCapacity] = useState(10);
  const [specificDate, setSpecificDate] = useState(() => new Date());
  const [pickSpecDate, setPickSpecDate] = useState(false);
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setHours(9, 0, 0, 0);
    return d;
  });
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setHours(17, 0, 0, 0);
    return d;
  });
  const [pickWhich, setPickWhich] = useState<"start" | "end" | null>(null);
  const [slots, setSlots] = useState<Array<{ id: string; day_of_week: number | null; specific_date?: string | null; is_blocked?: boolean; start_time: string; end_time: string; is_group_session?: boolean; group_capacity?: number }>>([]);

  const [subjects, setSubjects] = useState<Array<{ id: string; name: string }>>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [subjRate, setSubjRate] = useState("45");
  const [mySubjects, setMySubjects] = useState<Array<{ id: string; hourly_rate: number; subjects?: { name: string } | null }>>([]);

  const [qualTitle, setQualTitle] = useState("");
  const [qualInst, setQualInst] = useState("");
  const [qualPath, setQualPath] = useState<string | null>(null);
  const [quals, setQuals] = useState<Array<{ id: string; title: string; institution: string; verification_status: string }>>([]);

  const load = useCallback(async () => {
    if (!profile) return;
    const [av, s, ts, q] = await Promise.all([
      fetchCollectionFiltered<typeof slots[number]>(COLLECTIONS.AVAILABILITY, "teacher_id", profile.id),
      fetchCollectionFiltered<{ id: string; name: string; is_active?: boolean; display_order?: number }>(
        COLLECTIONS.SUBJECTS,
        "is_active",
        true
      ),
      fetchCollectionFiltered<{ id: string; subject_id: string; hourly_rate: number }>(
        COLLECTIONS.TEACHER_SUBJECTS,
        "teacher_id",
        profile.id
      ),
      fetchCollectionFiltered<typeof quals[number]>(
        COLLECTIONS.TEACHER_QUALIFICATIONS,
        "teacher_id",
        profile.id
      ),
    ]);
    setSlots(av);
    const sortedSubj = s.sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0));
    setSubjects(sortedSubj);
    if (sortedSubj[0] && !selectedSubjectId) setSelectedSubjectId(sortedSubj[0].id);

    const subMap = Object.fromEntries(sortedSubj.map((x) => [x.id, x]));
    setMySubjects(
      ts.map((x) => ({
        id: x.id,
        hourly_rate: x.hourly_rate,
        subjects: subMap[x.subject_id] ? { name: subMap[x.subject_id].name } : null,
      }))
    );
    setQuals(q);
  }, [profile, selectedSubjectId]);

  useEffect(() => {
    load();
  }, [load]);

  const saveAvailability = async () => {
    if (!profile) return;
    if (endDate <= startDate) {
      Alert.alert("Invalid Time Range", "End time must be after start time.");
      return;
    }
    const fmt = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:00`;
    try {
      const avId = `av_${profile.id}_${Date.now()}`;
      await setDoc(doc(firestoreDb, COLLECTIONS.AVAILABILITY, avId), {
        id: avId,
        teacher_id: profile.id,
        day_of_week: blockMode ? null : dayOfWeek,
        specific_date: blockMode ? specificDate.toISOString().slice(0, 10) : null,
        start_time: fmt(startDate),
        end_time: fmt(endDate),
        timezone: "UTC",
        is_recurring: !blockMode,
        is_blocked: blockMode,
        slot_duration_minutes: 60,
        is_group_session: !blockMode && groupSession,
        group_capacity: !blockMode && groupSession ? groupCapacity : null,
      });
      Alert.alert("Saved", blockMode ? "Blocked date exception added." : "Weekly availability added.");
      load();
    } catch (error) {
      Alert.alert("Error", error instanceof Error ? error.message : "Could not save slot");
    }
  };

  const saveSubject = async () => {
    if (!profile || !selectedSubjectId) return;
    try {
      const tsId = `${profile.id}_${selectedSubjectId}`;
      await setDoc(
        doc(firestoreDb, COLLECTIONS.TEACHER_SUBJECTS, tsId),
        {
          id: tsId,
          teacher_id: profile.id,
          subject_id: selectedSubjectId,
          hourly_rate: Number(subjRate) || 40,
          proficiency_level: "all_levels",
          description: "",
          is_active: true,
        },
        { merge: true }
      );
      Alert.alert("Saved", "Subject & rate saved.");
      load();
    } catch (error) {
      Alert.alert("Error", error instanceof Error ? error.message : "Could not save subject");
    }
  };

  const uploadDocFromPicker = async (fromCamera: boolean) => {
    if (!profile) return;
    let uri: string | null = null;
    let name = `credential_${Date.now()}.jpg`;
    let mime = "image/jpeg";

    if (fromCamera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Permission required", "Camera access is needed to photograph credentials.");
        return;
      }
      const res = await ImagePicker.launchCameraAsync({ quality: 0.8 });
      if (res.canceled || !res.assets?.[0]) return;
      uri = res.assets[0].uri;
    } else {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.[0]) return;
      uri = res.assets[0].uri;
      name = res.assets[0].name;
      mime = res.assets[0].mimeType || "application/pdf";
    }

    try {
      const path = `teacher-documents/${profile.id}/${Date.now()}_${name.replace(/\s+/g, "_")}`;
      await uploadBlobToStorage(path, uri, mime);
      setQualPath(path);
      Alert.alert("Uploaded", `Attached ${name}`);
    } catch (error) {
      Alert.alert("Upload Error", error instanceof Error ? error.message : "Could not upload document");
    }
  };

  const submitQualification = async () => {
    if (!profile || !qualTitle.trim() || !qualInst.trim()) return;
    try {
      const qualId = `qual_${Date.now()}`;
      await setDoc(doc(firestoreDb, COLLECTIONS.TEACHER_QUALIFICATIONS, qualId), {
        id: qualId,
        teacher_id: profile.id,
        title: qualTitle.trim(),
        institution: qualInst.trim(),
        field_of_study: "Academic Instruction",
        year_obtained: null,
        document_path: qualPath,
        verification_status: "pending",
        reviewer_notes: null,
        created_at: new Date().toISOString(),
      });
      setQualTitle("");
      setQualInst("");
      setQualPath(null);
      Alert.alert("Submitted", "Credential queued for admin verification.");
      load();
    } catch (error) {
      Alert.alert("Error", error instanceof Error ? error.message : "Failed to save qualification");
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 14 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {(["availability", "subjects", "verify"] as const).map((t) => (
          <Pressable
            key={t}
            onPress={() => setSubTab(t)}
            style={[
              styles.segBtn,
              {
                borderColor: subTab === t ? colors.secondary : colors.border,
                backgroundColor: subTab === t ? colors.secondary : colors.surface,
              },
            ]}
          >
            <Text style={{ color: subTab === t ? "#FFFFFF" : colors.text, fontWeight: "700", fontSize: 12, textTransform: "capitalize" }}>
              {t}
            </Text>
          </Pressable>
        ))}
      </View>

      {subTab === "availability" && (
        <>
          <Card>
            <Text style={[styles.title, { color: colors.text }]}>Availability &amp; Blocked Dates</Text>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
              <PrimaryButton title="Weekly Open Hours" onPress={() => setBlockMode(false)} variant={!blockMode ? "primary" : "outline"} style={{ flex: 1 }} />
              <PrimaryButton title="Block Specific Date" onPress={() => setBlockMode(true)} variant={blockMode ? "danger" : "outline"} style={{ flex: 1 }} />
            </View>
            {blockMode ? (
              <View style={{ marginVertical: 10 }}>
                <PrimaryButton title={`Blocked Date: ${specificDate.toISOString().slice(0, 10)}`} onPress={() => setPickSpecDate(true)} variant="outline" />
                {pickSpecDate && (
                  <DateTimePicker
                    value={specificDate}
                    mode="date"
                    minimumDate={new Date()}
                    onChange={(_e, d) => {
                      setPickSpecDate(false);
                      if (d) setSpecificDate(d);
                    }}
                  />
                )}
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginVertical: 10 }}>
                {DAYS.map((d, idx) => (
                  <Pressable
                    key={d}
                    onPress={() => setDayOfWeek(idx)}
                    style={[styles.chip, { borderColor: dayOfWeek === idx ? colors.secondary : colors.border, backgroundColor: dayOfWeek === idx ? colors.secondary : "transparent" }]}
                  >
                    <Text style={{ color: dayOfWeek === idx ? "#FFFFFF" : colors.text, fontWeight: "700", fontSize: 12 }}>{d}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 10 }}>
              <PrimaryButton title={`Start ${startDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`} onPress={() => setPickWhich("start")} variant="outline" style={{ flex: 1 }} />
              <PrimaryButton title={`End ${endDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`} onPress={() => setPickWhich("end")} variant="outline" style={{ flex: 1 }} />
            </View>
            {pickWhich && (
              <DateTimePicker
                value={pickWhich === "start" ? startDate : endDate}
                mode="time"
                onChange={(_e, d) => {
                  const target = pickWhich;
                  setPickWhich(null);
                  if (d) {
                    if (target === "start") setStartDate(d);
                    else setEndDate(d);
                  }
                }}
              />
            )}
            {!blockMode && (
              <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12, marginBottom: 12, gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>Allow group bookings</Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>Same course and time share one live room.</Text>
                  </View>
                  <Switch value={groupSession} onValueChange={setGroupSession} />
                </View>
                {groupSession && (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={{ color: colors.text, fontSize: 12, fontWeight: "600" }}>Maximum students</Text>
                    <View style={{ flexDirection: "row", gap: 6 }}>
                      {[2, 5, 10, 15, 20, 30].map((count) => (
                        <Pressable key={count} onPress={() => setGroupCapacity(count)} style={[styles.chip, { borderColor: groupCapacity === count ? colors.secondary : colors.border, backgroundColor: groupCapacity === count ? colors.secondary : "transparent" }]}>
                          <Text style={{ color: groupCapacity === count ? "#FFFFFF" : colors.text, fontWeight: "700", fontSize: 11 }}>{count}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                )}
              </View>
            )}
            <PrimaryButton title="Save Slot" onPress={saveAvailability} />
          </Card>

          {slots.map((s) => (
            <Card key={s.id} style={s.is_blocked ? { borderColor: colors.error, borderWidth: 1 } : undefined}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>
                  {s.specific_date ? s.specific_date : s.day_of_week !== null ? DAYS[s.day_of_week] : "Date"}: {s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)}
                </Text>
                <StatusPill status={s.is_blocked ? "rejected" : "active"} />
              </View>
              {s.is_group_session && <Text style={{ color: colors.secondary, fontSize: 11, marginTop: 5 }}>Group class • up to {s.group_capacity || 10} students</Text>}
            </Card>
          ))}
        </>
      )}

      {subTab === "subjects" && (
        <>
          <Card>
            <Text style={[styles.title, { color: colors.text }]}>Add Subject & Rate</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginVertical: 10 }}>
              {subjects.map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => setSelectedSubjectId(s.id)}
                  style={[styles.chip, { borderColor: selectedSubjectId === s.id ? colors.secondary : colors.border, backgroundColor: selectedSubjectId === s.id ? `${colors.secondary}20` : "transparent" }]}
                >
                  <Text style={{ color: colors.text, fontSize: 12, fontWeight: "600" }}>{s.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <TextInput value={subjRate} onChangeText={setSubjRate} keyboardType="numeric" placeholder="Hourly Rate (₹ INR)" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <PrimaryButton title="Save Subject Rate" onPress={saveSubject} />
          </Card>
          {mySubjects.map((ms) => (
            <Card key={ms.id}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>{ms.subjects?.name}</Text>
                <Text style={{ color: colors.secondary, fontWeight: "800" }}>₹{Number(ms.hourly_rate).toFixed(0)}/hr</Text>
              </View>
            </Card>
          ))}
        </>
      )}

      {subTab === "verify" && (
        <>
          <Card>
            <Text style={[styles.title, { color: colors.text }]}>Submit Credential Document</Text>
            <TextInput value={qualTitle} onChangeText={setQualTitle} placeholder="Degree / Certificate Title" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border, marginTop: 10 }]} />
            <TextInput value={qualInst} onChangeText={setQualInst} placeholder="University / Institution" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 10 }}>
              <PrimaryButton title="Pick File" onPress={() => uploadDocFromPicker(false)} variant="outline" style={{ flex: 1 }} />
              <PrimaryButton title="Use Camera" onPress={() => uploadDocFromPicker(true)} variant="outline" style={{ flex: 1 }} />
            </View>
            {qualPath && <Text style={{ color: colors.success, fontSize: 12, marginBottom: 8 }}>Document attached ready to submit.</Text>}
            <PrimaryButton title="Submit for Verification" onPress={submitQualification} />
          </Card>
          {quals.map((q) => (
            <Card key={q.id}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <View>
                  <Text style={{ color: colors.text, fontWeight: "700" }}>{q.title}</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>{q.institution}</Text>
                </View>
                <StatusPill status={q.verification_status} />
              </View>
            </Card>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  segBtn: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 10, alignItems: "center" },
  title: { fontSize: 16, fontWeight: "800" },
  chip: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, height: 46, fontSize: 14, marginBottom: 10 },
});
