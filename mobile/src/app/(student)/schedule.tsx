import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as DocumentPicker from "expo-document-picker";
import * as WebBrowser from "expo-web-browser";
import { doc, setDoc } from "firebase/firestore";
import {
  callMentoraApi,
  COLLECTIONS,
  firestoreDb,
  resolveStorageUrl,
  webApiBaseUrl,
  uploadBlobToStorage,
} from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, EmptyBox, PrimaryButton, StatusPill } from "@/components/MentoraUI";
import { LegalHelpModal } from "@/components/LegalHelpModal";

interface BookingRow {
  id: string;
  booking_ref?: string;
  start_at: string;
  end_at: string;
  duration_minutes: number;
  status: string;
  total_amount: number;
  cancellation_policy_applied?: string | null;
  subjects?: { name: string } | null;
  teacher?: { full_name: string } | null;
}

interface ClassRow {
  id: string;
  title: string;
  meeting_url: string;
  room_code: string;
  scheduled_start: string;
  status: string;
  session_summary?: string;
}

interface MaterialRow {
  id: string;
  title: string;
  file_path: string;
  file_name: string;
}

interface AssignmentRow {
  id: string;
  title: string;
  instructions: string;
  due_at: string;
  max_score: number;
}

export default function StudentScheduleTab() {
  const router = useRouter();
  const routeParams = useLocalSearchParams<{ tab?: string }>();
  const { profile, user } = useAuth();
  const { colors } = useMentoraTheme();
  const [showCancelPolicy, setShowCancelPolicy] = useState(false);
  const [tab, setTab] = useState<"bookings" | "calendar" | "classes" | "study">(() =>
    ["bookings", "calendar", "classes", "study"].includes(routeParams.tab || "")
      ? routeParams.tab as "bookings" | "calendar" | "classes" | "study"
      : "bookings"
  );
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [materials, setMaterials] = useState<MaterialRow[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const [reschedTarget, setReschedTarget] = useState<BookingRow | null>(null);
  const [reschedDate, setReschedDate] = useState(() => new Date(Date.now() + 86_400_000));
  const [pickKind, setPickKind] = useState<"date" | "time" | null>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    setRefreshing(true);
    try {
      const response = await callMentoraApi<{
        bookings?: BookingRow[];
        classes?: ClassRow[];
        materials?: MaterialRow[];
        assignments?: AssignmentRow[];
        error?: string;
      }>("/api/student/schedule", {}, user);
      if (!response.ok) throw new Error(response.data.error || "Could not load your schedule.");
      setBookings(response.data.bookings || []);
      setClasses(response.data.classes || []);
      setMaterials(response.data.materials || []);
      setAssignments(response.data.assignments || []);
    } catch (error) {
      Alert.alert("Schedule Unavailable", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setRefreshing(false);
    }
  }, [profile, user]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (["bookings", "calendar", "classes", "study"].includes(routeParams.tab || "")) {
      setTab(routeParams.tab as "bookings" | "calendar" | "classes" | "study");
    }
  }, [routeParams.tab]);

  const cancelBooking = (b: BookingRow) => {
    const hoursBefore = (Date.parse(b.start_at) - Date.now()) / 3_600_000;
    const policyMsg =
      hoursBefore >= 24
        ? "Free cancellation (24h+ notice): 100% refund queued if paid."
        : hoursBefore >= 2
        ? "Late cancellation (2-24h notice): 50% refund queued if paid."
        : "Last-minute cancellation (<2h notice): non-refundable.";

    Alert.alert("Confirm Cancellation", policyMsg, [
      { text: "Keep", style: "cancel" },
      {
        text: "Cancel Session",
        style: "destructive",
        onPress: async () => {
          const res = await callMentoraApi(`/api/bookings/${b.id}`, {
            method: "PATCH",
            body: JSON.stringify({ action: "cancel", reason: "Cancelled via Expo Go app" }),
          });
          if (!res.ok) Alert.alert("Error", res.data.error || "Cancellation failed");
          else {
            Alert.alert("Cancelled", policyMsg);
            load();
          }
        },
      },
    ]);
  };

  const confirmReschedule = async () => {
    if (!reschedTarget) return;
    const durMs = Math.max(15, reschedTarget.duration_minutes || 60) * 60_000;
    const newStart = reschedDate.toISOString();
    const newEnd = new Date(reschedDate.getTime() + durMs).toISOString();
    const res = await callMentoraApi(`/api/bookings/${reschedTarget.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        action: "reschedule",
        newStartAt: newStart,
        newEndAt: newEnd,
      }),
    });
    if (!res.ok) {
      Alert.alert("Reschedule Unavailable", res.data.error || "Slot unavailable");
      return;
    }
    setReschedTarget(null);
    Alert.alert("Rescheduled", "Reschedule request sent to teacher.");
    load();
  };

  const groupedCalendar = useMemo(() => {
    const groups: Record<string, BookingRow[]> = {};
    [...bookings]
      .sort((a, b) => a.start_at.localeCompare(b.start_at))
      .forEach((b) => {
        const day = new Date(b.start_at).toLocaleDateString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        });
        if (!groups[day]) groups[day] = [];
        groups[day].push(b);
      });
    return Object.entries(groups);
  }, [bookings]);

  const downloadMaterial = async (path: string) => {
    const url = await resolveStorageUrl(path);
    if (url) Linking.openURL(url);
    else Alert.alert("Unavailable", "Could not resolve Firebase Storage file link.");
  };

  const uploadSubmission = async (assignmentId: string) => {
    if (!profile) return;
    const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    try {
      const path = `assignment-submissions/${profile.id}/${assignmentId}_${Date.now()}_${asset.name.replace(/\s+/g, "_")}`;
      await uploadBlobToStorage(path, asset.uri, asset.mimeType || "application/pdf");
      const targetAssign = assignments.find((a) => a.id === assignmentId) as (AssignmentRow & { teacher_id?: string }) | undefined;
      const subId = `sub_${assignmentId}_${profile.id}`;
      await setDoc(
        doc(firestoreDb, COLLECTIONS.ASSIGNMENT_SUBMISSIONS, subId),
        {
          id: subId,
          assignment_id: assignmentId,
          student_id: profile.id,
          teacher_id: targetAssign?.teacher_id || "",
          content: `Uploaded ${asset.name} via Expo Go`,
          attachment_path: path,
          attachment_name: asset.name,
          status: "submitted",
          score: null,
          feedback: "",
          submitted_at: new Date().toISOString(),
        },
        { merge: true }
      );
      Alert.alert("Submitted!", "Your assignment file was uploaded to Firebase Storage.");
    } catch (err) {
      Alert.alert("Submission Error", err instanceof Error ? err.message : "Upload failed");
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={styles.tabRow}>
        {(["bookings", "calendar", "classes", "study"] as const).map((t) => (
          <Pressable
            key={t}
            onPress={() => setTab(t)}
            style={[
              styles.segBtn,
              {
                borderColor: tab === t ? colors.secondary : colors.border,
                backgroundColor: tab === t ? colors.secondary : colors.surface,
              },
            ]}
          >
            <Text style={{ color: tab === t ? "#FFFFFF" : colors.text, fontWeight: "700", fontSize: 11, textTransform: "capitalize" }}>
              {t === "study" ? "Study" : t}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        {tab === "bookings" && (
          bookings.length === 0 ? (
            <EmptyBox title="No bookings yet" subtitle="Reserve a teacher session from the Explore tab." />
          ) : (
            bookings.map((b) => (
              <Card key={b.id}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 15 }}>{b.subjects?.name || "Session"}</Text>
                  <StatusPill status={b.status} />
                </View>
                <Text style={{ color: colors.secondary, fontSize: 11, fontWeight: "700", marginTop: 2 }}>
                  {b.booking_ref || b.id.slice(0, 8)}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
                  {b.teacher?.full_name} • {new Date(b.start_at).toLocaleString()} ({b.duration_minutes}m) • ₹{Number(b.total_amount).toFixed(2)}
                </Text>
                {["pending", "confirmed", "rescheduled"].includes(b.status) && (
                  <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                    <PrimaryButton
                      title="Reschedule"
                      onPress={() => {
                        setReschedTarget(b);
                        setReschedDate(new Date(b.start_at));
                      }}
                      variant="outline"
                      style={{ flex: 1 }}
                    />
                    <PrimaryButton title="Cancel" onPress={() => cancelBooking(b)} variant="danger" style={{ flex: 1 }} />
                  </View>
                )}
                {["cancelled", "rejected", "no_show"].includes(b.status) && (
                  <View
                    style={{
                      marginTop: 10,
                      padding: 10,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: `${colors.error}45`,
                      backgroundColor: `${colors.error}10`,
                      gap: 6,
                    }}
                  >
                    <Text style={{ color: colors.error, fontWeight: "800", fontSize: 12 }}>
                      {b.status === "cancelled"
                        ? "Booking Cancelled"
                        : b.status === "rejected"
                          ? "Booking Declined"
                          : "Marked No-Show"}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11, lineHeight: 16 }}>
                      {b.cancellation_policy_applied ||
                        "Refund eligibility follows MENTORA cancellation tiers (>=24h: 100%, 2-24h: 50%, <2h: 0%). Classroom links are revoked."}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 8, marginTop: 2 }}>
                      <PrimaryButton
                        title="Policy"
                        onPress={() => setShowCancelPolicy(true)}
                        variant="outline"
                        style={{ flex: 1 }}
                      />
                      <PrimaryButton
                        title="Rebook Teacher"
                        onPress={() => router.push("/(student)/explore")}
                        style={{ flex: 1 }}
                      />
                    </View>
                  </View>
                )}
              </Card>
            ))
          )
        )}

        {tab === "calendar" && (
          groupedCalendar.length === 0 ? (
            <EmptyBox title="Calendar is open" subtitle="Scheduled tutoring sessions appear grouped by local date." />
          ) : (
            groupedCalendar.map(([day, items]) => (
              <Card key={day}>
                <Text style={{ color: colors.secondary, fontWeight: "800", fontSize: 14, marginBottom: 8 }}>{day}</Text>
                <View style={{ gap: 8 }}>
                  {items.map((b) => (
                    <View key={b.id} style={{ backgroundColor: colors.surfaceVariant, borderRadius: 10, padding: 10, gap: 4 }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                        <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>{b.subjects?.name}</Text>
                        <StatusPill status={b.status} />
                      </View>
                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                        {new Date(b.start_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} –{" "}
                        {new Date(b.end_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} • {b.teacher?.full_name}
                      </Text>
                    </View>
                  ))}
                </View>
              </Card>
            ))
          )
        )}

        {tab === "classes" && (
          classes.length === 0 ? (
            <Card style={{ gap: 10 }}>
              <EmptyBox
                title="No upcoming classes"
                subtitle="Confirmed bookings automatically generate live classroom links when scheduled."
              />
              <PrimaryButton title="Explore Teachers to Book" onPress={() => router.push("/(student)/explore")} />
            </Card>
          ) : (
            classes.map((cls) => (
              <Card key={cls.id}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 15 }}>{cls.title}</Text>
                  <StatusPill status={cls.status} />
                </View>
                <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
                  Room: {cls.room_code} • {new Date(cls.scheduled_start).toLocaleString()}
                </Text>
                {cls.session_summary ? (
                  <Text style={{ color: colors.secondary, fontSize: 12, marginTop: 6 }}>
                    Teacher Feedback: {cls.session_summary}
                  </Text>
                ) : null}
                {cls.status !== "ended" && (
                  <View style={{ marginTop: 10 }}>
                    <PrimaryButton
                      title={cls.status === "live" ? "Join Live Class Now" : "Check / Join Class"}
                      onPress={async () => {
                        const access = await callMentoraApi<{
                          accessToken?: string;
                          waitingForTeacher?: boolean;
                          error?: string;
                        }>(`/api/classes/${cls.id}/access`, {}, user);
                        if (!access.ok || !access.data.accessToken) {
                          Alert.alert("Classroom unavailable", access.data.error || "Could not verify your class access.");
                          return;
                        }
                        if (access.data.waitingForTeacher) {
                          Alert.alert("Waiting for teacher", "You can join as soon as your teacher starts the class.");
                          return;
                        }
                        const roomUrl = `${webApiBaseUrl}/mobile-classroom/${cls.id}?uid=${encodeURIComponent(profile?.id || "")}&token=${encodeURIComponent(access.data.accessToken)}`;
                        await WebBrowser.openBrowserAsync(roomUrl);
                      }}
                    />
                  </View>
                )}
              </Card>
            ))
          )
        )}

        {tab === "study" && (
          <>
            <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800" }}>Learning Materials ({materials.length})</Text>
            {materials.map((m) => (
              <Card key={m.id}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>{m.title}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 8 }}>{m.file_name}</Text>
                <PrimaryButton title="Download Material" onPress={() => downloadMaterial(m.file_path)} variant="outline" />
              </Card>
            ))}

            <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800", marginTop: 8 }}>Assignments ({assignments.length})</Text>
            {assignments.map((a) => (
              <Card key={a.id}>
                <Text style={{ color: colors.text, fontWeight: "700" }}>{a.title}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 12, marginVertical: 4 }}>{a.instructions}</Text>
                <PrimaryButton title="Pick File & Submit" onPress={() => uploadSubmission(a.id)} />
              </Card>
            ))}
          </>
        )}
      </ScrollView>

      <Modal visible={Boolean(reschedTarget)} animationType="slide" transparent>
        <View style={{ flex: 1, backgroundColor: "rgba(7,11,20,0.65)", justifyContent: "flex-end" }}>
          <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12 }}>
            <Text style={{ color: colors.text, fontSize: 18, fontWeight: "800" }}>
              Reschedule {reschedTarget?.booking_ref || "Booking"}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <PrimaryButton title={reschedDate.toLocaleDateString()} onPress={() => setPickKind("date")} variant="outline" style={{ flex: 1 }} />
              <PrimaryButton title={reschedDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} onPress={() => setPickKind("time")} variant="outline" style={{ flex: 1 }} />
            </View>
            {pickKind && (
              <DateTimePicker
                value={reschedDate}
                mode={pickKind}
                minimumDate={new Date()}
                onChange={(_e, d) => {
                  const kind = pickKind;
                  if (Platform.OS !== "ios") setPickKind(null);
                  if (d) {
                    const next = new Date(reschedDate);
                    if (kind === "date") next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
                    else next.setHours(d.getHours(), d.getMinutes(), 0, 0);
                    setReschedDate(next);
                  }
                }}
              />
            )}
            <PrimaryButton title="Confirm Reschedule" onPress={confirmReschedule} />
            <PrimaryButton title="Close" onPress={() => setReschedTarget(null)} variant="outline" />
          </View>
        </View>
      </Modal>

      <LegalHelpModal
        visible={showCancelPolicy}
        initialTab={3}
        onClose={() => setShowCancelPolicy(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tabRow: { flexDirection: "row", gap: 6, paddingHorizontal: 16, paddingTop: 12 },
  segBtn: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 10, alignItems: "center" },
});
