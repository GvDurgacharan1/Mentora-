import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { callMentoraApi } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, PrimaryButton, StatusPill } from "@/components/MentoraUI";
import { PdfExportButton } from "@/components/PdfExportButton";

interface AdminTeacherItem {
  id: string;
  headline: string;
  primary_qualification: string;
  teaching_mode: string;
  verification_status: string;
  rejection_reason: string | null;
  profiles?: { full_name: string; email: string; username?: string | null } | null;
}

interface AdminUserItem {
  id: string;
  full_name: string;
  email: string;
  username?: string | null;
  role: string;
  status: string;
  created_at?: string;
  student_profile?: { grade_level?: string; course?: string; academic_year?: string } | null;
}

interface AdminQualificationItem {
  id: string;
  teacher_id: string;
  title?: string;
  institution?: string;
  year_obtained?: string;
  document_path?: string;
  verification_status: string;
  profiles?: { full_name?: string; email?: string } | null;
}

export type AdminManagementMode = "users" | "students" | "teachers" | "verification";

interface CreatedTeacherResult {
  full_name: string;
  username: string | null;
  email: string;
  generated_email?: boolean;
  password: string;
}

export default function AdminUsersTab() {
  return <AdminManagementScreen mode="users" />;
}

export function AdminManagementScreen({ mode }: { mode: AdminManagementMode }) {
  const { profile, user } = useAuth();
  const { colors } = useMentoraTheme();
  const [teachers, setTeachers] = useState<AdminTeacherItem[]>([]);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [qualifications, setQualifications] = useState<AdminQualificationItem[]>([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState(mode === "students" ? "student" : mode === "teachers" ? "teacher" : "all");
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTeacherId, setActiveTeacherId] = useState<string | null>(null);
  const [decisionMode, setDecisionMode] = useState<"rejected" | "documents_requested">("rejected");
  const [reasonNote, setReasonNote] = useState("");
  const [showCreateTeacher, setShowCreateTeacher] = useState(false);
  const [teacherName, setTeacherName] = useState("");
  const [teacherUsername, setTeacherUsername] = useState("");
  const [teacherEmail, setTeacherEmail] = useState("");
  const [teacherPassword, setTeacherPassword] = useState("");
  const [teacherQualification, setTeacherQualification] = useState("Certified Educator");
  const [teacherRate, setTeacherRate] = useState("35");
  const [teacherMode, setTeacherMode] = useState<"online" | "hybrid" | "in_person">("online");
  const [teacherAutoApprove, setTeacherAutoApprove] = useState(true);
  const [creatingTeacher, setCreatingTeacher] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] = useState<CreatedTeacherResult | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const response = await callMentoraApi<{
        users?: AdminUserItem[];
        students?: AdminUserItem[];
        teachers?: Array<AdminTeacherItem & { created_at?: string }>;
        qualifications?: AdminQualificationItem[];
        error?: string;
      }>("/api/admin/mobile-data?view=management", {}, user);
      if (!response.ok) throw new Error(response.data.error || "Could not load admin records.");
      const data = response.data;
      setTeachers((data.teachers || []).sort((a, b) => ((a.created_at || "") < (b.created_at || "") ? 1 : -1)));
      const rows = mode === "students" ? data.students || [] : data.users || [];
      setUsers(rows.sort((a, b) => ((a.created_at || "") < (b.created_at || "") ? 1 : -1)));
      setQualifications(data.qualifications || []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load admin records.");
    } finally {
      setRefreshing(false);
    }
  }, [mode, user]);

  useEffect(() => {
    load();
  }, [load]);

  const verifyTeacher = async (
    id: string,
    decision: "approved" | "rejected" | "documents_requested",
    notes?: string
  ) => {
    try {
      const res = await callMentoraApi("/api/admin/verify-teacher", {
        method: "POST",
        body: JSON.stringify({
          teacherId: id,
          decision,
          reason: notes?.trim() || (decision === "approved" ? "Approved via mobile admin" : "Review required"),
          requestedDocuments: decision === "documents_requested" ? ["Degree / ID Verification"] : [],
        }),
      }, user);
      if (!res.ok) throw new Error(res.data.error || "Could not verify teacher");
      setActiveTeacherId(null);
      setReasonNote("");
      Alert.alert("Updated", `Teacher status updated (${decision.replace("_", " ")}).`);
      await load();
    } catch (error) {
      Alert.alert("Verification Error", error instanceof Error ? error.message : "Could not verify teacher");
    }
  };

  const toggleUserStatus = async (u: AdminUserItem) => {
    const nextStatus = u.status === "suspended" ? "active" : "suspended";
    try {
      const res = await callMentoraApi("/api/admin/users", {
        method: "PATCH",
        body: JSON.stringify({ userId: u.id, status: nextStatus }),
      }, user);
      if (!res.ok) throw new Error(res.data.error || "Status update failed");
      await load();
    } catch (error) {
      Alert.alert("Update Error", error instanceof Error ? error.message : "Status update failed");
    }
  };

  const decideQualification = async (qualificationId: string, decision: "approved" | "rejected") => {
    try {
      const response = await callMentoraApi("/api/admin/verify-teacher", {
        method: "POST",
        body: JSON.stringify({ action: "decide_qualification", qualificationId, decision }),
      }, user);
      if (!response.ok) throw new Error(response.data.error || "Could not update qualification.");
      Alert.alert("Updated", `Qualification ${decision}.`);
      await load();
    } catch (error) {
      Alert.alert("Verification Error", error instanceof Error ? error.message : "Could not update qualification.");
    }
  };

  const openQualificationDocument = async (item: AdminQualificationItem) => {
    if (!item.document_path) return;
    try {
      const response = await callMentoraApi<{ signedUrl?: string }>(
        `/api/admin/documents?path=${encodeURIComponent(item.document_path)}&bucket=teacher-documents`,
        {},
        user
      );
      if (!response.ok || !response.data.signedUrl) throw new Error(response.data.error || "Document is unavailable.");
      await Linking.openURL(response.data.signedUrl);
    } catch (error) {
      Alert.alert("Could not open document", error instanceof Error ? error.message : "Please try again.");
    }
  };

  const handleCreateTeacher = async () => {
    setCreateError(null);
    if (!teacherName.trim()) {
      setCreateError("Teacher full name is required.");
      return;
    }
    if (!teacherUsername.trim() && !teacherEmail.trim()) {
      setCreateError("Provide a username, an email address, or both.");
      return;
    }
    if (!teacherPassword || teacherPassword.length < 8) {
      setCreateError("Password must be at least 8 characters.");
      return;
    }

    setCreatingTeacher(true);
    try {
      const res = await callMentoraApi<{
        teacher?: {
          full_name: string;
          username?: string | null;
          email: string;
          generated_email?: boolean;
        };
        error?: string;
      }>("/api/admin/teachers", {
        method: "POST",
        body: JSON.stringify({
          fullName: teacherName.trim(),
          username: teacherUsername.trim() || undefined,
          email: teacherEmail.trim() || undefined,
          password: teacherPassword,
          qualification: teacherQualification.trim() || "Certified Educator",
          hourlyRate: Number(teacherRate || 35),
          teachingMode: teacherMode,
          autoApprove: teacherAutoApprove,
        }),
      }, user);
      if (!res.ok) {
        setCreateError(res.data.error || "Could not create teacher portal.");
        return;
      }

      setCreatedBanner({
        full_name: res.data.teacher?.full_name || teacherName.trim(),
        username: res.data.teacher?.username ?? null,
        email: res.data.teacher?.email || teacherEmail.trim(),
        generated_email: res.data.teacher?.generated_email,
        password: teacherPassword,
      });
      setTeacherName("");
      setTeacherUsername("");
      setTeacherEmail("");
      setTeacherPassword("");
      setTeacherQualification("Certified Educator");
      setTeacherRate("35");
      setShowCreateTeacher(false);
      await load();
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Could not create teacher portal.");
    } finally {
      setCreatingTeacher(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (mode === "students" && u.role !== "student") return false;
      if (mode === "teachers" && u.role !== "teacher") return false;
      if (mode === "users" && roleFilter !== "all" && u.role !== roleFilter) return false;
      if (
        q &&
        !u.full_name.toLowerCase().includes(q) &&
        !u.email.toLowerCase().includes(q) &&
        !(u.username || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [mode, roleFilter, search, users]);

  const title = mode === "students" ? "Student Management" : mode === "teachers" ? "Teacher Management" : mode === "verification" ? "Teacher Verification" : "User Management";

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 14 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <Text style={{ color: colors.text, fontSize: 20, fontWeight: "800", flex: 1 }}>{title}</Text>
        {mode === "users" && <PdfExportButton type="users" />}
        {mode === "students" && <PdfExportButton type="students" />}
        {mode === "teachers" && <PrimaryButton title={showCreateTeacher ? "Close Form" : "+ Teacher Portal"} onPress={() => setShowCreateTeacher((prev) => !prev)} variant={showCreateTeacher ? "outline" : "primary"} />}
      </View>
      {loadError ? <Card><Text style={{ color: colors.error, fontSize: 13 }}>{loadError}</Text><PrimaryButton title="Retry" onPress={load} variant="outline" style={{ marginTop: 10 }} /></Card> : null}

      {mode === "teachers" && createdBanner ? (
        <Card style={{ borderColor: colors.success, borderWidth: 1 }}>
          <Text style={{ color: colors.success, fontWeight: "800", fontSize: 14 }}>
            Teacher Portal Created: {createdBanner.full_name}
          </Text>
          {createdBanner.username ? (
            <Text style={{ color: colors.text, fontSize: 12, marginTop: 4 }}>
              Username: @{createdBanner.username}
            </Text>
          ) : null}
          <Text style={{ color: colors.text, fontSize: 12, marginTop: 2 }}>
            {createdBanner.generated_email ? "Auth Email" : "Email"}: {createdBanner.email}
          </Text>
          <Text style={{ color: colors.text, fontSize: 12, marginTop: 2 }}>
            Password: {createdBanner.password}
          </Text>
          <PrimaryButton
            title="Dismiss"
            onPress={() => setCreatedBanner(null)}
            variant="outline"
            style={{ marginTop: 10 }}
          />
        </Card>
      ) : null}

      {mode === "teachers" && showCreateTeacher ? (
        <Card>
          <Text style={{ color: colors.text, fontSize: 15, fontWeight: "800", marginBottom: 4 }}>
            Create Teacher Portal
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 10 }}>
            Enter a username, an email address, or both alongside a password (8+ chars).
          </Text>
          {createError ? (
            <Text style={{ color: colors.error, fontSize: 12, fontWeight: "600", marginBottom: 8 }}>
              {createError}
            </Text>
          ) : null}
          <View style={{ gap: 8 }}>
            <TextInput
              value={teacherName}
              onChangeText={setTeacherName}
              placeholder="Full Name *"
              placeholderTextColor={colors.textMuted}
              style={[styles.reasonInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceVariant }]}
            />
            <TextInput
              value={teacherUsername}
              onChangeText={setTeacherUsername}
              autoCapitalize="none"
              placeholder="Username (any format, e.g. ananya)"
              placeholderTextColor={colors.textMuted}
              style={[styles.reasonInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceVariant }]}
            />
            <TextInput
              value={teacherEmail}
              onChangeText={setTeacherEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="Email (optional if username given)"
              placeholderTextColor={colors.textMuted}
              style={[styles.reasonInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceVariant }]}
            />
            <TextInput
              value={teacherPassword}
              onChangeText={setTeacherPassword}
              secureTextEntry
              placeholder="Initial Password (min 8 characters) *"
              placeholderTextColor={colors.textMuted}
              style={[styles.reasonInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceVariant }]}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                value={teacherQualification}
                onChangeText={setTeacherQualification}
                placeholder="Qualification"
                placeholderTextColor={colors.textMuted}
                style={[styles.reasonInput, { flex: 1, color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceVariant }]}
              />
              <TextInput
                value={teacherRate}
                onChangeText={setTeacherRate}
                keyboardType="numeric"
                placeholder="Rate $"
                placeholderTextColor={colors.textMuted}
                style={[styles.reasonInput, { width: 88, color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceVariant }]}
              />
            </View>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {(["online", "hybrid", "in_person"] as const).map((mode) => (
                <Pressable
                  key={mode}
                  onPress={() => setTeacherMode(mode)}
                  style={{
                    flex: 1,
                    paddingVertical: 8,
                    borderRadius: 10,
                    alignItems: "center",
                    backgroundColor: teacherMode === mode ? colors.primary : colors.surfaceVariant,
                  }}
                >
                  <Text style={{ color: teacherMode === mode ? "#FFFFFF" : colors.text, fontSize: 12, fontWeight: "700" }}>
                    {mode.replace("_", " ")}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={() => setTeacherAutoApprove((prev) => !prev)}
              style={{
                paddingVertical: 8,
                paddingHorizontal: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: teacherAutoApprove ? colors.success : colors.border,
                backgroundColor: colors.surfaceVariant,
              }}
            >
              <Text style={{ color: colors.text, fontSize: 12, fontWeight: "700" }}>
                {teacherAutoApprove ? "✓ Activate teacher portal immediately" : "○ Require separate verification"}
              </Text>
            </Pressable>
            <PrimaryButton
              title={creatingTeacher ? "Creating Portal..." : "Create Teacher Portal"}
              onPress={handleCreateTeacher}
              loading={creatingTeacher}
            />
          </View>
        </Card>
      ) : null}

      {mode === "verification" ? <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800", marginTop: 2 }}>Teacher Verification Queue</Text> : null}
      {mode === "verification" ? teachers.map((t) => (
        <Card key={t.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: colors.text, fontWeight: "700" }}>{t.profiles?.full_name || t.profiles?.email}</Text>
            <StatusPill status={t.verification_status} />
          </View>
          {(t.profiles?.username || t.profiles?.email) ? (
            <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "600", marginTop: 2 }}>
              {t.profiles?.username ? `@${t.profiles.username} • ` : ""}
              {t.profiles?.email || ""}
            </Text>
          ) : null}
          <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>{t.headline}</Text>
          {t.primary_qualification ? (
            <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
              {t.primary_qualification} • {t.teaching_mode}
            </Text>
          ) : null}
          {t.rejection_reason ? (
            <Text style={{ color: colors.warning, fontSize: 12, marginTop: 4 }}>
              Latest feedback: {t.rejection_reason}
            </Text>
          ) : null}

          {activeTeacherId === t.id ? (
            <View style={{ marginTop: 10, gap: 8 }}>
              <TextInput
                value={reasonNote}
                onChangeText={setReasonNote}
                placeholder={
                  decisionMode === "documents_requested"
                    ? "List required documents (e.g., Degree & Photo ID)..."
                    : "Enter rejection reason..."
                }
                placeholderTextColor={colors.textMuted}
                style={[styles.reasonInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surfaceVariant }]}
              />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <PrimaryButton
                  title={decisionMode === "documents_requested" ? "Send Request" : "Confirm Reject"}
                  onPress={() => verifyTeacher(t.id, decisionMode, reasonNote)}
                  variant={decisionMode === "documents_requested" ? "primary" : "danger"}
                  disabled={!reasonNote.trim()}
                  style={{ flex: 1 }}
                />
                <PrimaryButton title="Cancel" onPress={() => setActiveTeacherId(null)} variant="outline" style={{ flex: 1 }} />
              </View>
            </View>
          ) : t.verification_status !== "approved" ? (
            <View style={{ flexDirection: "row", gap: 6, marginTop: 8 }}>
              <PrimaryButton title="Approve" onPress={() => verifyTeacher(t.id, "approved")} variant="success" style={{ flex: 1 }} />
              <PrimaryButton
                title="Req Docs"
                onPress={() => {
                  setActiveTeacherId(t.id);
                  setDecisionMode("documents_requested");
                  setReasonNote("");
                }}
                variant="outline"
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Reject"
                onPress={() => {
                  setActiveTeacherId(t.id);
                  setDecisionMode("rejected");
                  setReasonNote("");
                }}
                variant="danger"
                style={{ flex: 1 }}
              />
            </View>
          ) : null}
        </Card>
      )) : null}

      {mode === "verification" ? (
        <>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800", marginTop: 8 }}>Submitted Qualifications ({qualifications.length})</Text>
          {qualifications.map((item) => (
            <Card key={item.id}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ color: colors.text, flex: 1, fontWeight: "700" }}>{item.title || "Qualification"}</Text>
                <StatusPill status={item.verification_status} />
              </View>
              <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>{item.profiles?.full_name || item.profiles?.email || item.teacher_id} · {item.institution || "Institution not specified"}{item.year_obtained ? ` · ${item.year_obtained}` : ""}</Text>
              {item.document_path ? <PrimaryButton title="View secure document" onPress={() => void openQualificationDocument(item)} variant="outline" style={{ marginTop: 8 }} /> : null}
              {item.verification_status !== "approved" && (
                <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                  <PrimaryButton title="Approve" onPress={() => decideQualification(item.id, "approved")} variant="success" style={{ flex: 1 }} />
                  <PrimaryButton title="Reject" onPress={() => decideQualification(item.id, "rejected")} variant="danger" style={{ flex: 1 }} />
                </View>
              )}
            </Card>
          ))}
        </>
      ) : null}

      {mode !== "verification" ? <Text style={{ color: colors.text, fontSize: 18, fontWeight: "800", marginTop: 6 }}>{title} ({filteredUsers.length})</Text> : null}
      {mode !== "verification" ? <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder={mode === "students" ? "Search students..." : mode === "teachers" ? "Search teachers..." : "Search name, @username, or email..."}
        placeholderTextColor={colors.textMuted}
        style={[styles.reasonInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
      /> : null}
      {mode === "users" ? <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        {["all", "student", "teacher", "admin"].map((role) => (
          <Pressable
            key={role}
            onPress={() => setRoleFilter(role)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 10,
              backgroundColor: roleFilter === role ? colors.primary : colors.surfaceVariant,
            }}
          >
            <Text style={{ color: roleFilter === role ? "#FFFFFF" : colors.text, fontSize: 12, fontWeight: "700", textTransform: "capitalize" }}>
              {role}
            </Text>
          </Pressable>
        ))}
      </View> : null}

      {mode !== "verification" ? filteredUsers.map((u) => (
        <Card key={u.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: "700" }}>{u.full_name || u.email}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {u.username ? `@${u.username} • ` : ""}
                {u.email}
              </Text>
          {mode === "students" && u.student_profile ? (
            <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>
              {[u.student_profile.grade_level, u.student_profile.course, u.student_profile.academic_year].filter(Boolean).join(" · ") || "Student profile"}
            </Text>
          ) : null}
          {mode === "teachers" ? (() => {
            const teacher = teachers.find((item) => item.id === u.id);
            return teacher ? <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4 }}>{teacher.headline || teacher.primary_qualification || "Teacher profile"} · {teacher.verification_status}</Text> : null;
          })() : null}
            </View>
            <View style={{ gap: 4, alignItems: "flex-end" }}>
              <StatusPill status={u.role} />
              <StatusPill status={u.status} />
            </View>
          </View>
          {u.id !== profile?.id && u.role !== "admin" && (
            <PrimaryButton
              title={u.status === "suspended" ? "Activate Account" : "Suspend Account"}
              onPress={() => toggleUserStatus(u)}
              variant={u.status === "suspended" ? "success" : "danger"}
            />
          )}
        </Card>
      )) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  reasonInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
});
