import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Pressable,
  View,
} from "react-native";
import { callMentoraApi } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, EmptyBox, PrimaryButton, StatusPill } from "@/components/MentoraUI";
import { PdfExportButton, type PdfExportType } from "@/components/PdfExportButton";

export type AdminWorkspaceSection =
  | "bookings"
  | "classes"
  | "payments"
  | "complaints"
  | "subjects"
  | "reviews"
  | "reports"
  | "content"
  | "audit"
  | "commissions";

type AdminRow = Record<string, unknown> & { id: string };

interface AdminDataResponse {
  items?: AdminRow[];
  refunds?: AdminRow[];
  payouts?: AdminRow[];
  teachers?: AdminRow[];
  stats?: Record<string, number>;
  bookingStatus?: Record<string, number>;
  paymentStatus?: Record<string, number>;
  popularSubjects?: Array<{ id: string; name: string; bookings: number }>;
  cms?: {
    hero_badge?: string;
    hero_title?: string;
    hero_subtitle?: string;
    featured_notice?: string;
    faq_items?: Array<{ q: string; a: string }>;
  } | null;
  error?: string;
}

const EMPTY_CMS = { hero_badge: "", hero_title: "", hero_subtitle: "", featured_notice: "", faq_items: [] as Array<{ q: string; a: string }> };

const SECTION_TITLES: Record<AdminWorkspaceSection, string> = {
  bookings: "Bookings",
  classes: "Classes",
  payments: "Payments & Refunds",
  complaints: "Complaints",
  subjects: "Subjects",
  reviews: "Reviews",
  reports: "Reports",
  content: "Content Management",
  audit: "Audit Logs",
  commissions: "Teacher Commissions",
};

function value(row: unknown, key: string, fallback = "") {
  if (!row || typeof row !== "object") return fallback;
  const raw = (row as Record<string, unknown>)[key];
  if (typeof raw === "string" || typeof raw === "number") return String(raw);
  return fallback;
}

function dateText(raw?: string) {
  if (!raw) return "";
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw : date.toLocaleString();
}

export function AdminWorkspaceScreen({ section }: { section: AdminWorkspaceSection }) {
  const { user } = useAuth();
  const { colors } = useMentoraTheme();
  const [data, setData] = useState<AdminDataResponse>({});
  const [queryText, setQueryText] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("General");
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementBody, setAnnouncementBody] = useState("");
  const [targetRole, setTargetRole] = useState("all");
  const [cms, setCms] = useState(EMPTY_CMS);
  const [faqQuestion, setFaqQuestion] = useState("");
  const [faqAnswer, setFaqAnswer] = useState("");
  const [commissionDraft, setCommissionDraft] = useState<Record<string, string>>({});
  const [teacherSearch, setTeacherSearch] = useState("");
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutStart, setPayoutStart] = useState(() => new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10));
  const [payoutEnd, setPayoutEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [payoutReference, setPayoutReference] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    setLoading(true);
    try {
      const response = await callMentoraApi<AdminDataResponse>(`/api/admin/mobile-data?view=${section}`, {}, user);
      if (!response.ok) throw new Error(response.data.error || "Could not load this admin section.");
      setData(response.data);
      if (section === "payments") setSelectedTeacherId((current) => current || response.data.teachers?.[0]?.id || "");
      if (section === "content") setCms({ ...EMPTY_CMS, ...(response.data.cms || {}) });
      if (section === "commissions") {
        const drafts: Record<string, string> = {};
        (response.data.items || []).forEach((item) => { drafts[item.id] = value(item, "commission_rate", "0"); });
        setCommissionDraft(drafts);
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load this admin section.");
    } finally {
      setLoading(false);
    }
  }, [section, user]);

  useEffect(() => { void load(); }, [load]);

  const items = data.items || [];
  const filteredItems = useMemo(() => {
    const needle = queryText.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => Object.values(item).some((entry) => {
      if (typeof entry === "string" || typeof entry === "number") return String(entry).toLowerCase().includes(needle);
      if (entry && typeof entry === "object") return Object.values(entry as Record<string, unknown>).some((nested) => typeof nested === "string" && nested.toLowerCase().includes(needle));
      return false;
    }));
  }, [items, queryText]);

  const post = async (
    path: string,
    body: Record<string, unknown>,
    successMessage?: string,
    key?: string
  ): Promise<boolean> => {
    const actionKey = key || String(body.id || body.bookingId || body.refundId || body.reviewId || "action");
    setBusyId(actionKey);
    try {
      const response = await callMentoraApi<AdminDataResponse>(path, {
        method: "POST",
        body: JSON.stringify(body),
      }, user);
      if (!response.ok) throw new Error(response.data.error || "The update could not be saved.");
      if (successMessage) Alert.alert("Updated", successMessage);
      await load();
      return true;
    } catch (error) {
      Alert.alert("Could not save", error instanceof Error ? error.message : "Please check your connection and try again.");
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const postSubject = async (path: string, method: "POST" | "PATCH", body: Record<string, unknown>) => {
    setBusyId(String(body.id || "subject"));
    try {
      const response = await callMentoraApi<AdminDataResponse>(path, { method, body: JSON.stringify(body) }, user);
      if (!response.ok) throw new Error(response.data.error || "The subject update failed.");
      setName("");
      Alert.alert("Saved", method === "POST" ? "Subject added." : "Subject updated.");
      await load();
    } catch (error) {
      Alert.alert("Could not save subject", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusyId(null);
    }
  };

  const openCancelBooking = (booking: AdminRow) => {
    Alert.alert("Cancel booking?", "This uses the server booking workflow and records the admin action.", [
      { text: "Keep booking", style: "cancel" },
      { text: "Cancel booking", style: "destructive", onPress: () => void post("/api/admin/bookings", { action: "admin_cancel", bookingId: booking.id, reason: "Cancelled by MENTORA administrator", refundPercent: 100 }, "Booking cancelled.", booking.id) },
    ]);
  };

  const submitSubject = () => {
    if (!name.trim()) {
      Alert.alert("Subject name required", "Enter a subject name before adding it.");
      return;
    }
    void postSubject("/api/admin/subjects", "POST", { name: name.trim(), category: category.trim() || "General" });
  };

  const submitAnnouncement = () => {
    if (!announcementTitle.trim() || !announcementBody.trim()) {
      Alert.alert("Announcement incomplete", "Enter both a title and a message.");
      return;
    }
    void post("/api/admin/operations", {
      action: "announcement_create",
      title: announcementTitle.trim(),
      body: announcementBody.trim(),
      targetRole,
      isPublished: true,
    }, "Announcement published.", "announcement-create").then((success) => {
      if (!success) return;
      setAnnouncementTitle("");
      setAnnouncementBody("");
    });
  };

  const disbursePayout = async () => {
    const amount = Number(payoutAmount);
    if (!selectedTeacherId) return Alert.alert("Select a teacher", "Choose a teacher before disbursing a payout.");
    if (!Number.isFinite(amount) || amount <= 0) return Alert.alert("Invalid amount", "Enter a positive payout amount.");
    if (!payoutStart || !payoutEnd || payoutStart > payoutEnd) return Alert.alert("Invalid period", "Enter a valid payout period.");
    const saved = await post("/api/admin/operations", {
      action: "payout_disburse",
      teacherId: selectedTeacherId,
      amount,
      currency: "INR",
      periodStart: payoutStart,
      periodEnd: payoutEnd,
      referenceCode: payoutReference.trim() || null,
    }, "Payout recorded and teacher notified.", "payout-create");
    if (saved) {
      setPayoutAmount("");
      setPayoutReference("");
    }
  };

  const renderContent = () => {
    if (section === "reports") {
      const stats = data.stats || {};
      const cards: Array<[string, string]> = [
        ["Students", String(stats.students ?? 0)], ["Teachers", String(stats.teachers ?? 0)],
        ["Active users", String(stats.activeUsers ?? 0)], ["Teacher verification pending", String(stats.pendingTeachers ?? 0)],
        ["Bookings", String(stats.bookings ?? 0)], ["Completed bookings", String(stats.completedBookings ?? 0)],
        ["Gross paid", `₹${Number(stats.grossPaid || 0).toFixed(2)}`], ["Platform commission", `₹${Number(stats.platformCommission || 0).toFixed(2)}`],
        ["Paid payouts", `₹${Number(stats.teacherPayouts || 0).toFixed(2)}`], ["Pending refunds", String(stats.pendingRefunds ?? 0)],
        ["Completed sessions", String(stats.completedSessions ?? 0)], ["Learning hours", `${(Number(stats.learningMinutes || 0) / 60).toFixed(1)}h`],
      ];
      return (
        <>
          <View style={styles.metricGrid}>
            {cards.map(([label, amount]) => <Card key={label} style={styles.metricCard}><Text style={[styles.metricValue, { color: colors.secondary }]}>{amount}</Text><Text style={[styles.muted, { color: colors.textMuted }]}>{label}</Text></Card>)}
          </View>
          <Card>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Booking status</Text>
            {Object.entries(data.bookingStatus || {}).map(([status, count]) => <View key={status} style={styles.statRow}><Text style={{ color: colors.text, textTransform: "capitalize" }}>{status.replace(/_/g, " ")}</Text><StatusPill status={String(count)} /></View>)}
          </Card>
          <Card>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Payment status</Text>
            {Object.entries(data.paymentStatus || {}).map(([status, count]) => <View key={status} style={styles.statRow}><Text style={{ color: colors.text, textTransform: "capitalize" }}>{status.replace(/_/g, " ")}</Text><StatusPill status={String(count)} /></View>)}
          </Card>
          <Card>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Popular subjects</Text>
            {(data.popularSubjects || []).length === 0 ? <Text style={{ color: colors.textMuted }}>No subject booking data yet.</Text> : (data.popularSubjects || []).map((subject) => <View key={subject.id} style={styles.statRow}><Text style={{ color: colors.text, flex: 1 }}>{subject.name}</Text><Text style={{ color: colors.secondary, fontWeight: "800" }}>{subject.bookings} bookings</Text></View>)}
          </Card>
        </>
      );
    }

    if (section === "subjects") return (
      <>
        <Card>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Add subject</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Subject name" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <TextInput value={category} onChangeText={setCategory} placeholder="Category" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <PrimaryButton title="Add subject" onPress={submitSubject} loading={busyId === "subject"} />
        </Card>
        {filteredItems.map((item) => (
          <Card key={item.id}>
            <View style={styles.rowBetween}><View style={{ flex: 1 }}><Text style={[styles.cardTitle, { color: colors.text }]}>{value(item, "name", "Subject")}</Text><Text style={[styles.muted, { color: colors.textMuted }]}>{value(item, "category", "General")}</Text></View><StatusPill status={item.is_active === false ? "archived" : "active"} /></View>
            <PrimaryButton title={item.is_active === false ? "Restore subject" : "Archive subject"} onPress={() => void postSubject("/api/admin/subjects", "PATCH", { id: item.id, isActive: item.is_active === false })} variant="outline" style={{ marginTop: 10 }} />
          </Card>
        ))}
      </>
    );

    if (section === "reviews") return (
      <>
        {filteredItems.map((item) => (
          <Card key={item.id}>
            <View style={styles.rowBetween}><Text style={[styles.cardTitle, { color: colors.text }]}>{value(item, "rating", "0")}★ Review</Text><StatusPill status={item.is_hidden ? "hidden" : "visible"} /></View>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 6 }]}>Student: {value(item, "student_id", "Unknown")} · Teacher: {value(item, "teacher_id", "Unknown")}</Text>
            <Text style={{ color: colors.text, marginTop: 8 }}>{value(item, "comment", "No written comment.")}</Text>
            <PrimaryButton title={item.is_hidden ? "Restore review" : "Hide review"} onPress={() => void post("/api/admin/operations", { action: "review_moderate", reviewId: item.id, isHidden: !item.is_hidden }, item.is_hidden ? "Review restored." : "Review hidden.", item.id)} variant={item.is_hidden ? "success" : "danger"} style={{ marginTop: 10 }} />
          </Card>
        ))}
      </>
    );

    if (section === "complaints") return (
      <>
        {filteredItems.map((item) => (
          <Card key={item.id}>
            <View style={styles.rowBetween}><Text style={[styles.cardTitle, { flex: 1, color: colors.text }]}>{value(item, "subject", "Support case")}</Text><StatusPill status={value(item, "status", "open")} /></View>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 4 }]}>Reporter: {value(item, "reporter_id", "Unknown")}</Text>
            <Text style={{ color: colors.text, marginTop: 8 }}>{value(item, "description", "No description provided.")}</Text>
            {item.resolution_notes ? <Text style={[styles.muted, { color: colors.textMuted, marginTop: 6 }]}>Notes: {value(item, "resolution_notes")}</Text> : null}
            {!(["resolved", "dismissed"].includes(value(item, "status"))) && <View style={styles.actionRow}>
              <PrimaryButton title="Investigate" onPress={() => void post("/api/admin/operations", { action: "complaint_update", complaintId: item.id, status: "investigating", resolutionNotes: "Under investigation by MENTORA admin" }, "Complaint marked as investigating.", item.id)} variant="outline" style={{ flex: 1 }} />
              <PrimaryButton title="Resolve" onPress={() => void post("/api/admin/operations", { action: "complaint_update", complaintId: item.id, status: "resolved", resolutionNotes: "Resolved by MENTORA admin" }, "Complaint resolved.", item.id)} variant="success" style={{ flex: 1 }} />
              <PrimaryButton title="Dismiss" onPress={() => void post("/api/admin/operations", { action: "complaint_update", complaintId: item.id, status: "dismissed", resolutionNotes: "Dismissed by MENTORA admin" }, "Complaint dismissed.", item.id)} variant="danger" style={{ flex: 1 }} />
            </View>}
          </Card>
        ))}
      </>
    );

    if (section === "bookings") return (
      <>
        {filteredItems.map((item) => (
          <Card key={item.id}>
            <View style={styles.rowBetween}><Text style={[styles.cardTitle, { color: colors.text, flex: 1 }]}>{value(item, "booking_ref", item.id)}</Text><StatusPill status={value(item, "status", "unknown")} /></View>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 6 }]}>{value(item.subject, "name", "Subject")}</Text>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 4 }]}>Student: {value(item.student, "full_name", value(item, "student_id", "Unknown"))}</Text>
            <Text style={[styles.muted, { color: colors.textMuted }]}>Teacher: {value(item.teacher, "full_name", value(item, "teacher_id", "Unknown"))}</Text>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 4 }]}>{dateText(value(item, "start_at"))} · {value(item, "duration_minutes", "0")} min · ₹{Number(item.total_amount || 0).toFixed(2)}</Text>
            {["pending", "confirmed", "rescheduled"].includes(value(item, "status")) && <PrimaryButton title="Cancel booking" onPress={() => openCancelBooking(item)} variant="danger" style={{ marginTop: 10 }} loading={busyId === item.id} />}
          </Card>
        ))}
      </>
    );

    if (section === "classes") return (
      <>
        {filteredItems.map((item) => (
          <Card key={item.id}>
            <View style={styles.rowBetween}><Text style={[styles.cardTitle, { color: colors.text, flex: 1 }]}>{value(item, "title", value(item, "class_name", `Class ${item.id.slice(0, 8)}`))}</Text><StatusPill status={value(item, "status", "scheduled")} /></View>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 6 }]}>Teacher: {value(item.teacher, "full_name", value(item, "teacher_id", "Unknown"))}</Text>
            <Text style={[styles.muted, { color: colors.textMuted }]}>Student: {value(item.student, "full_name", value(item, "student_id", "Unknown"))}</Text>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 4 }]}>{dateText(value(item, "start_at", value(item, "scheduled_at")))}</Text>
            {item.booking_id ? <Text style={[styles.muted, { color: colors.textMuted, marginTop: 4 }]}>Booking: {value(item, "booking_id")}</Text> : null}
          </Card>
        ))}
      </>
    );

    if (section === "payments") return (
      <>
        {filteredItems.map((item) => (
          <Card key={item.id}>
            <View style={styles.rowBetween}><Text style={[styles.cardTitle, { color: colors.text, flex: 1 }]}>₹{Number(item.amount || 0).toFixed(2)}</Text><StatusPill status={value(item, "status", "unknown")} /></View>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 5 }]}>{value(item, "provider", "Payment")} · {value(item, "payment_method", "")}</Text>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 3 }]}>Receipt: {value(item, "receipt_number", value(item, "id"))}</Text>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 3 }]}>{dateText(value(item, "created_at"))}</Text>
            {item.failure_reason ? <Text style={{ color: colors.error, fontSize: 12, marginTop: 5 }}>{value(item, "failure_reason")}</Text> : null}
          </Card>
        ))}
        <Card>
          <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 9 }]}>Disburse teacher payout</Text>
          <TextInput value={teacherSearch} onChangeText={setTeacherSearch} placeholder="Search teacher" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <View style={{ gap: 5, marginBottom: 9 }}>
            {(data.teachers || []).filter((teacher) => {
              const term = teacherSearch.trim().toLowerCase();
              return !term || `${value(teacher.profiles, "full_name")} ${value(teacher.profiles, "email")} ${teacher.id}`.toLowerCase().includes(term);
            }).slice(0, 6).map((teacher) => (
              <Pressable key={teacher.id} onPress={() => setSelectedTeacherId(teacher.id)} style={[styles.teacherOption, { borderColor: selectedTeacherId === teacher.id ? colors.secondary : colors.border, backgroundColor: selectedTeacherId === teacher.id ? `${colors.secondary}14` : colors.surface }]}>
                <Text style={{ color: colors.text, fontWeight: selectedTeacherId === teacher.id ? "800" : "600" }}>{value(teacher.profiles, "full_name", "Teacher")}</Text>
                <Text style={[styles.muted, { color: colors.textMuted }]}>{value(teacher.profiles, "email")}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput value={payoutAmount} onChangeText={setPayoutAmount} keyboardType="decimal-pad" placeholder="Payout amount (₹)" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <View style={styles.actionRow}>
            <TextInput value={payoutStart} onChangeText={setPayoutStart} placeholder="Period start YYYY-MM-DD" placeholderTextColor={colors.textMuted} style={[styles.input, styles.dateInput, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={payoutEnd} onChangeText={setPayoutEnd} placeholder="Period end YYYY-MM-DD" placeholderTextColor={colors.textMuted} style={[styles.input, styles.dateInput, { color: colors.text, borderColor: colors.border }]} />
          </View>
          <TextInput value={payoutReference} onChangeText={setPayoutReference} placeholder="Transfer reference (optional)" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border, marginTop: 8 }]} />
          <PrimaryButton title="Record payout" onPress={() => void disbursePayout()} loading={busyId === "payout-create"} style={{ marginTop: 10 }} />
        </Card>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Refund queue ({(data.refunds || []).length})</Text>
        {(data.refunds || []).filter((item) => !queryText || JSON.stringify(item).toLowerCase().includes(queryText.toLowerCase())).map((item) => (
          <Card key={item.id}>
            <View style={styles.rowBetween}><Text style={[styles.cardTitle, { color: colors.text, flex: 1 }]}>₹{Number(item.amount || 0).toFixed(2)} · {value(item, "reason", "Refund")}</Text><StatusPill status={value(item, "status", "unknown")} /></View>
            {value(item, "status") === "pending" && <View style={styles.actionRow}>
              <PrimaryButton title="Approve" onPress={() => void post("/api/admin/operations", { action: "refund_process", refundId: item.id, approve: true }, "Refund approved.", item.id)} variant="success" style={{ flex: 1 }} />
              <PrimaryButton title="Reject" onPress={() => void post("/api/admin/operations", { action: "refund_process", refundId: item.id, approve: false }, "Refund rejected.", item.id)} variant="danger" style={{ flex: 1 }} />
            </View>}
          </Card>
        ))}
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Payouts ({(data.payouts || []).length})</Text>
        {(data.payouts || []).slice(0, 20).map((item) => <Card key={item.id}><View style={styles.rowBetween}><Text style={{ color: colors.text, fontWeight: "800" }}>₹{Number(item.amount || 0).toFixed(2)}</Text><StatusPill status={value(item, "status", "unknown")} /></View><Text style={[styles.muted, { color: colors.textMuted, marginTop: 5 }]}>{value(item, "teacher_id", "Teacher")} · {value(item, "reference_code", item.id)}</Text></Card>)}
      </>
    );

    if (section === "content") return (
      <>
        <Card>
          <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 8 }]}>Homepage content</Text>
          <TextInput value={cms.hero_badge} onChangeText={(hero_badge) => setCms((current) => ({ ...current, hero_badge }))} placeholder="Hero badge" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <TextInput value={cms.hero_title} onChangeText={(hero_title) => setCms((current) => ({ ...current, hero_title }))} placeholder="Hero title" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border, marginTop: 8 }]} />
          <TextInput value={cms.hero_subtitle} onChangeText={(hero_subtitle) => setCms((current) => ({ ...current, hero_subtitle }))} placeholder="Hero subtitle" placeholderTextColor={colors.textMuted} multiline style={[styles.input, styles.multiline, { color: colors.text, borderColor: colors.border }]} />
          <TextInput value={cms.featured_notice} onChangeText={(featured_notice) => setCms((current) => ({ ...current, featured_notice }))} placeholder="Featured notice" placeholderTextColor={colors.textMuted} multiline style={[styles.input, styles.multiline, { color: colors.text, borderColor: colors.border }]} />
          <Text style={[styles.muted, { color: colors.textMuted, marginTop: 10, marginBottom: 5 }]}>Frequently asked questions</Text>
          {cms.faq_items.map((faq, index) => (
            <View key={`faq-${index}`} style={{ marginTop: 8 }}>
              <TextInput value={faq.q} onChangeText={(q) => setCms((current) => ({ ...current, faq_items: current.faq_items.map((item, i) => i === index ? { ...item, q } : item) }))} placeholder="Question" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
              <TextInput value={faq.a} onChangeText={(a) => setCms((current) => ({ ...current, faq_items: current.faq_items.map((item, i) => i === index ? { ...item, a } : item) }))} placeholder="Answer" placeholderTextColor={colors.textMuted} multiline style={[styles.input, styles.multiline, { color: colors.text, borderColor: colors.border, marginTop: 6 }]} />
              <PrimaryButton title="Remove FAQ" onPress={() => setCms((current) => ({ ...current, faq_items: current.faq_items.filter((_, i) => i !== index) }))} variant="danger" style={{ marginTop: 5 }} />
            </View>
          ))}
          <TextInput value={faqQuestion} onChangeText={setFaqQuestion} placeholder="New FAQ question" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border, marginTop: 9 }]} />
          <TextInput value={faqAnswer} onChangeText={setFaqAnswer} placeholder="New FAQ answer" placeholderTextColor={colors.textMuted} multiline style={[styles.input, styles.multiline, { color: colors.text, borderColor: colors.border, marginTop: 6 }]} />
          <PrimaryButton title="Add FAQ" onPress={() => {
            if (!faqQuestion.trim() || !faqAnswer.trim()) return Alert.alert("FAQ incomplete", "Enter a question and an answer.");
            setCms((current) => ({ ...current, faq_items: [...current.faq_items, { q: faqQuestion.trim(), a: faqAnswer.trim() }] }));
            setFaqQuestion("");
            setFaqAnswer("");
          }} variant="outline" style={{ marginTop: 6 }} />
          <PrimaryButton title="Save homepage content" onPress={() => void post("/api/admin/operations", { action: "setting_update", key: "cms_homepage_content", value: cms, description: "Public homepage content and FAQ items." }, "Homepage content saved.", "cms-save")} loading={busyId === "cms-save"} style={{ marginTop: 10 }} />
        </Card>
        <Card>
          <Text style={[styles.cardTitle, { color: colors.text, marginBottom: 8 }]}>Publish announcement</Text>
          <TextInput value={announcementTitle} onChangeText={setAnnouncementTitle} placeholder="Announcement title" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <TextInput value={announcementBody} onChangeText={setAnnouncementBody} placeholder="Write the message" placeholderTextColor={colors.textMuted} multiline style={[styles.input, styles.multiline, { color: colors.text, borderColor: colors.border }]} />
          <View style={styles.actionRow}>{["all", "student", "teacher"].map((role) => <Pressable key={role} onPress={() => setTargetRole(role)} style={[styles.chip, { backgroundColor: targetRole === role ? colors.secondary : colors.surfaceVariant }]}><Text style={{ color: targetRole === role ? "#FFF" : colors.text, textTransform: "capitalize", fontWeight: "700" }}>{role}</Text></Pressable>)}</View>
          <PrimaryButton title="Publish announcement" onPress={submitAnnouncement} loading={busyId === "announcement-create"} style={{ marginTop: 10 }} />
        </Card>
        {filteredItems.map((item) => (
          <Card key={item.id}>
            <View style={styles.rowBetween}><Text style={[styles.cardTitle, { color: colors.text, flex: 1 }]}>{value(item, "title", "Announcement")}</Text><StatusPill status={item.is_published ? "published" : "draft"} /></View>
            <Text style={{ color: colors.text, marginTop: 7 }}>{value(item, "body")}</Text>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 6 }]}>Audience: {value(item, "target_role", "all")} · {dateText(value(item, "created_at"))}</Text>
            <View style={styles.actionRow}>
              <PrimaryButton title={item.is_published ? "Unpublish" : "Publish"} onPress={() => void post("/api/admin/operations", { action: "announcement_update", id: item.id, isPublished: !item.is_published }, "Announcement updated.", item.id)} variant="outline" style={{ flex: 1 }} />
              <PrimaryButton title="Delete" onPress={() => Alert.alert("Delete announcement?", "This cannot be undone.", [{ text: "Keep", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => void post("/api/admin/operations", { action: "announcement_delete", id: item.id }, "Announcement deleted.", item.id) }])} variant="danger" style={{ flex: 1 }} />
            </View>
          </Card>
        ))}
      </>
    );

    if (section === "commissions") return (
      <>
        {filteredItems.map((item) => (
          <Card key={item.id}>
            <View style={styles.rowBetween}><View style={{ flex: 1 }}><Text style={[styles.cardTitle, { color: colors.text }]}>{value(item.profiles, "full_name", "Teacher")}</Text><Text style={[styles.muted, { color: colors.textMuted }]}>{value(item.profiles, "email")}</Text></View><StatusPill status={value(item, "verification_status", "pending")} /></View>
            <View style={styles.actionRow}><TextInput value={commissionDraft[item.id] ?? value(item, "commission_rate", "0")} onChangeText={(text) => setCommissionDraft((current) => ({ ...current, [item.id]: text }))} keyboardType="decimal-pad" placeholder="Commission %" placeholderTextColor={colors.textMuted} style={[styles.input, styles.commissionInput, { color: colors.text, borderColor: colors.border }]} /><PrimaryButton title="Save rate" onPress={() => void post("/api/admin/operations", { action: "commission_update", teacherId: item.id, commissionRate: Number(commissionDraft[item.id] ?? item.commission_rate ?? 0) }, "Commission rate updated.", item.id)} style={{ flex: 1 }} /></View>
          </Card>
        ))}
      </>
    );

    if (section === "audit") return (
      <>
        {filteredItems.map((item) => (
          <Card key={item.id}>
            <View style={styles.rowBetween}><Text style={[styles.cardTitle, { color: colors.text, flex: 1 }]}>{value(item, "action", "Admin activity")}</Text><StatusPill status={value(item, "actor_role", "system")} /></View>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 5 }]}>{value(item, "entity_type", "record")} · {value(item, "entity_id", "")}</Text>
            <Text style={[styles.muted, { color: colors.textMuted, marginTop: 4 }]}>Actor: {value(item, "actor_id", "System")} · {dateText(value(item, "created_at"))}</Text>
          </Card>
        ))}
      </>
    );

    return <EmptyBox title="No records found" subtitle="Pull down to refresh or try a different search." />;
  };

  const showSearch = !["reports"].includes(section);
  const singlePdfType: Partial<Record<AdminWorkspaceSection, PdfExportType>> = {
    bookings: "bookings",
    payments: "revenue",
    audit: "audit",
  };
  const reportPdfTypes: Array<[PdfExportType, string]> = [
    ["revenue", "Revenue"],
    ["bookings", "Bookings"],
    ["teachers", "Teachers"],
    ["students", "Students"],
    ["users", "Users"],
    ["audit", "Audit"],
  ];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
    >
      <View style={styles.heading}>
        <View style={styles.headingRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.text }]}>{SECTION_TITLES[section]}</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>{section === "reports" ? "Live summary of platform activity" : `${items.length} record${items.length === 1 ? "" : "s"}`}</Text>
          </View>
          {singlePdfType[section] && <PdfExportButton type={singlePdfType[section]!} />}
        </View>
      </View>
      {section === "reports" && <View style={styles.exportRow}>{reportPdfTypes.map(([type, label]) => <PdfExportButton key={type} type={type} label={`${label} PDF`} />)}</View>}
      {loadError ? <Card><Text style={{ color: colors.error }}>{loadError}</Text><PrimaryButton title="Retry" onPress={() => void load()} variant="outline" style={{ marginTop: 10 }} /></Card> : null}
      {showSearch && section !== "subjects" && section !== "content" && <TextInput value={queryText} onChangeText={setQueryText} placeholder="Search records" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />}
      {loading && items.length === 0 ? <Card><Text style={{ color: colors.textMuted }}>Loading {SECTION_TITLES[section].toLowerCase()}…</Text></Card> : null}
      {!loading && !loadError && section !== "reports" && filteredItems.length === 0 && section !== "payments" && section !== "content" && section !== "subjects" ? <EmptyBox title={`No ${SECTION_TITLES[section].toLowerCase()} found`} subtitle="New records will appear here when they are created." /> : null}
      {!loading && !loadError && renderContent()}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 36, gap: 13 },
  heading: { marginBottom: 2 },
  headingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  exportRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  title: { fontSize: 22, fontWeight: "900" },
  subtitle: { fontSize: 12, marginTop: 4 },
  cardTitle: { fontSize: 15, fontWeight: "800" },
  muted: { fontSize: 12, lineHeight: 18 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  multiline: { minHeight: 90, textAlignVertical: "top", marginTop: 8 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  chip: { flex: 1, alignItems: "center", borderRadius: 10, paddingVertical: 8 },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  metricCard: { width: "48%", minHeight: 82, padding: 12 },
  metricValue: { fontSize: 20, fontWeight: "900" },
  metricLabel: { fontSize: 11 },
  statRow: { minHeight: 34, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#DBEAFE" },
  sectionTitle: { fontSize: 16, fontWeight: "800", marginTop: 5 },
  commissionInput: { flex: 1 },
  dateInput: { flex: 1, minWidth: 0 },
  teacherOption: { borderWidth: 1, borderRadius: 10, padding: 9 },
});

