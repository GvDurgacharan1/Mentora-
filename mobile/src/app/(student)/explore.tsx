import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import DateTimePicker from "@react-native-community/datetimepicker";
import { AlertTriangle, Award, CheckCircle2, Globe2, Heart, Monitor, RotateCcw, Search, ShieldCheck, Star } from "lucide-react-native";
import { collection, deleteDoc, doc, getDocs, query, setDoc, where } from "firebase/firestore";
import {
  callMentoraApi,
  COLLECTIONS,
  fetchCollectionFiltered,
  fetchDocsMap,
  firestoreDb,
} from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, EmptyBox, PrimaryButton } from "@/components/MentoraUI";
import { LegalHelpModal } from "@/components/LegalHelpModal";

interface AvailRule {
  id: string;
  teacher_id: string;
  day_of_week: number | null;
  specific_date: string | null;
  start_time: string;
  end_time: string;
  is_recurring: boolean;
  is_blocked: boolean;
  slot_duration_minutes: number;
  is_group_session?: boolean;
  group_capacity?: number;
}

interface BusyRange {
  id?: string;
  teacher_id?: string;
  subject_id?: string;
  start_at: string;
  end_at: string;
  status: string;
  group_session_id?: string | null;
  group_capacity?: number | null;
}

interface TeacherRow {
  id: string;
  headline: string;
  bio: string;
  primary_qualification?: string;
  teaching_methodology?: string;
  teaching_mode?: string;
  languages?: string[];
  hourly_rate: number;
  years_experience: number;
  rating_avg: number;
  review_count: number;
  profiles?: { full_name: string; avatar_url?: string | null } | null;
  teacher_subjects?: Array<{
    id: string;
    subject_id: string;
    hourly_rate: number;
    subjects?: { id: string; name: string } | null;
  }>;
}

interface SubjectRow {
  id: string;
  name: string;
  category: string;
}

interface ReviewRow {
  id: string;
  rating: number;
  comment: string;
  student?: { full_name: string } | null;
}

function buildOpenSlotsForDate(
  dateStr: string,
  rules: AvailRule[],
  busy: BusyRange[],
  durationMin: number,
  subjectId?: string
): Array<{ startIso: string; label: string; isOpen: boolean; reason?: string; groupSeatsLeft?: number }> {
  const target = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(target.getTime())) return [];
  const dow = target.getUTCDay();
  const openRules = rules.filter(
    (r) => !r.is_blocked && ((r.is_recurring && r.day_of_week === dow) || (!r.is_recurring && r.specific_date === dateStr))
  );
  const blockedRules = rules.filter(
    (r) => r.is_blocked && ((r.is_recurring && r.day_of_week === dow) || (!r.is_recurring && r.specific_date === dateStr))
  );
  const effectiveRules =
    openRules.length > 0
      ? openRules
      : [
          { id: "f1", teacher_id: "", day_of_week: dow, specific_date: dateStr, start_time: "09:00:00", end_time: "12:00:00", is_recurring: false, is_blocked: false, slot_duration_minutes: 60 },
          { id: "f2", teacher_id: "", day_of_week: dow, specific_date: dateStr, start_time: "14:00:00", end_time: "18:00:00", is_recurring: false, is_blocked: false, slot_duration_minutes: 60 },
        ];

  const out: Array<{ startIso: string; label: string; isOpen: boolean; reason?: string; groupSeatsLeft?: number }> = [];
  const seen = new Set<string>();
  const nowMs = Date.now();

  for (const r of effectiveRules) {
    const [sh, sm] = r.start_time.split(":").map(Number);
    const [eh, em] = r.end_time.split(":").map(Number);
    let cursor = sh * 60 + sm;
    const endM = eh * 60 + em;
    while (cursor + durationMin <= endM) {
      const hh = Math.floor(cursor / 60);
      const mm = cursor % 60;
      const startIso = `${dateStr}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00.000Z`;
      if (!seen.has(startIso)) {
        seen.add(startIso);
        const startMs = Date.parse(startIso);
        const endMs = startMs + durationMin * 60_000;
        let reason: string | undefined;
        let groupSeatsLeft: number | undefined;
        if (startMs <= nowMs + 5 * 60_000) reason = "Past";
        else if (
          blockedRules.some((b) => {
            const [bsh, bsm] = b.start_time.split(":").map(Number);
            const [beh, bem] = b.end_time.split(":").map(Number);
            const bs = Date.parse(`${dateStr}T${String(bsh).padStart(2, "0")}:${String(bsm).padStart(2, "0")}:00.000Z`);
            const be = Date.parse(`${dateStr}T${String(beh).padStart(2, "0")}:${String(bem).padStart(2, "0")}:00.000Z`);
            return startMs < be && bs < endMs;
          })
        ) {
          reason = "Blocked";
        } else {
          const endIso = new Date(endMs).toISOString();
          const overlaps = busy.filter((b) => startMs < Date.parse(b.end_at) && Date.parse(b.start_at) < endMs);
          const matchingGroup = overlaps.length > 0 && Boolean(r.is_group_session) &&
            Boolean(overlaps[0].group_session_id) && overlaps.every((booking) =>
              booking.group_session_id === overlaps[0].group_session_id &&
              booking.start_at === startIso &&
              booking.end_at === endIso &&
              Boolean(booking.group_capacity) &&
              (!subjectId || booking.subject_id === subjectId)
            );
          const capacity = matchingGroup
            ? Math.min(...overlaps.map((booking) => Number(booking.group_capacity)))
            : r.is_group_session ? Math.min(30, Math.max(2, Number(r.group_capacity) || 10)) : 0;
          const seatCount = new Set(overlaps.map((booking) => booking.id || `${booking.start_at}_${booking.subject_id}`)).size;
          if (overlaps.length > 0 && (!matchingGroup || seatCount >= capacity)) reason = "Booked";
          else if (capacity > 0) groupSeatsLeft = capacity - seatCount;
        }

        const localStr = new Date(startIso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        out.push({
          startIso,
          label: `${localStr} (${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")} UTC)`,
          isOpen: !reason,
          reason,
          groupSeatsLeft,
        });
      }
      cursor += Math.min(60, durationMin);
    }
  }
  return out.sort((a, b) => a.startIso.localeCompare(b.startIso));
}

export default function StudentExploreTab() {
  const router = useRouter();
  const { profile } = useAuth();
  const { colors } = useMentoraTheme();

  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [allAvail, setAllAvail] = useState<Record<string, AvailRule[]>>({});
  const [allBusy, setAllBusy] = useState<Record<string, BusyRange[]>>({});
  const [favorites, setFavorites] = useState<Set<string>>(new Set());

  const [search, setSearch] = useState("");
  const [minRate, setMinRate] = useState("");
  const [maxRate, setMaxRate] = useState("");
  const [qualFilter, setQualFilter] = useState("all");
  const [modeFilter, setModeFilter] = useState("all");
  const [minRating, setMinRating] = useState(0);
  const [sortBy, setSortBy] = useState<"rating" | "price_asc" | "exp">("rating");
  const [refreshing, setRefreshing] = useState(false);

  const [modalTeacher, setModalTeacher] = useState<TeacherRow | null>(null);
  const [modalMode, setModalMode] = useState<"profile" | "book">("profile");
  const [teacherReviews, setTeacherReviews] = useState<ReviewRow[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [slotDate, setSlotDate] = useState(() => new Date(Date.now() + 86_400_000));
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [selectedSlotIso, setSelectedSlotIso] = useState("");
  const [availabilityLoadingTeacherId, setAvailabilityLoadingTeacherId] = useState<string | null>(null);
  const [duration, setDuration] = useState(60);
  const [notes, setNotes] = useState("");
  const [payProvider, setPayProvider] = useState<"razorpay" | "stripe" | "sandbox">("razorpay");
  const [payMethod, setPayMethod] = useState<"upi" | "card" | "netbanking">("upi");
  const [bookingLoading, setBookingLoading] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [bookingOutcome, setBookingOutcome] = useState<{
    type: "success" | "payment_failed";
    bookingId: string;
    bookingRef: string;
    teacherName: string;
    provider: string;
    receiptNumber?: string;
    errorMessage?: string;
  } | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [rawTeachers, rawSubjects, rawTs, rawAvail, favRows] = await Promise.all([
        fetchCollectionFiltered<TeacherRow>(COLLECTIONS.TEACHER_PROFILES, "verification_status", "approved"),
        fetchCollectionFiltered<SubjectRow & { is_active?: boolean; display_order?: number }>(
          COLLECTIONS.SUBJECTS,
          "is_active",
          true
        ),
        fetchCollectionFiltered<{
          id: string;
          teacher_id: string;
          subject_id: string;
          hourly_rate: number;
        }>(COLLECTIONS.TEACHER_SUBJECTS),
        fetchCollectionFiltered<AvailRule>(COLLECTIONS.AVAILABILITY),
        profile
          ? fetchCollectionFiltered<{ id: string; teacher_id: string }>(
              COLLECTIONS.FAVORITES,
              "student_id",
              profile.id
            )
          : Promise.resolve([]),
      ]);

      const subMap = Object.fromEntries(rawSubjects.map((s) => [s.id, s]));
      const profMap = await fetchDocsMap<{ id: string; full_name: string; avatar_url?: string | null }>(
        COLLECTIONS.PROFILES,
        rawTeachers.map((t) => t.id)
      );

      const hydratedTeachers = rawTeachers
        .map((t) => ({
          ...t,
          profiles: profMap[t.id] ?? null,
          teacher_subjects: rawTs
            .filter((ts) => ts.teacher_id === t.id)
            .map((ts) => ({
              id: ts.id,
              subject_id: ts.subject_id,
              hourly_rate: ts.hourly_rate,
              subjects: subMap[ts.subject_id] ? { id: ts.subject_id, name: subMap[ts.subject_id].name } : null,
            })),
        }))
        .sort((a, b) => Number(b.rating_avg || 0) - Number(a.rating_avg || 0));

      setTeachers(hydratedTeachers);
      const sortedSubjects = rawSubjects.sort(
        (a, b) => Number(a.display_order || 0) - Number(b.display_order || 0)
      );
      setSubjects(sortedSubjects);
      if (sortedSubjects[0]) {
        setSelectedSubjectId((prev) => prev || sortedSubjects[0].id);
      }

      const avMap: Record<string, AvailRule[]> = {};
      rawAvail.forEach((r) => {
        if (!avMap[r.teacher_id]) avMap[r.teacher_id] = [];
        avMap[r.teacher_id].push(r);
      });
      setAllAvail(avMap);

      setFavorites(new Set(favRows.map((f) => f.teacher_id)));
    } finally {
      setRefreshing(false);
    }
  }, [profile]);

  useEffect(() => {
    load();
  }, [load]);

  const resetFilters = () => {
    setSearch("");
    setMinRate("");
    setMaxRate("");
    setQualFilter("all");
    setModeFilter("all");
    setMinRating(0);
    setSortBy("rating");
  };

  const openTeacherModal = async (t: TeacherRow, mode: "profile" | "book") => {
    setBookingOutcome(null);
    setModalTeacher(t);
    setModalMode(mode);
    setSelectedSlotIso("");
    if (t.teacher_subjects?.[0]?.subject_id) {
      setSelectedSubjectId(t.teacher_subjects[0].subject_id);
    }

    setAvailabilityLoadingTeacherId(t.id);
    try {
      const [revSnap, slotsApi] = await Promise.all([
        getDocs(query(
          collection(firestoreDb, COLLECTIONS.REVIEWS),
          where("teacher_id", "==", t.id),
          where("is_hidden", "==", false)
        )),
        callMentoraApi<{ busySlots?: BusyRange[] }>(`/api/teachers/${t.id}/slots`),
      ]);

      if (slotsApi.ok && Array.isArray(slotsApi.data.busySlots)) {
        setAllBusy((prev) => ({ ...prev, [t.id]: slotsApi.data.busySlots! }));
      } else {
        throw new Error(slotsApi.data.error || "Could not refresh this teacher's availability.");
      }

      const rawRevs = revSnap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as ReviewRow & { student_id?: string; is_hidden?: boolean; created_at?: string })
        .sort((a, b) => ((a.created_at || "") < (b.created_at || "") ? 1 : -1));
      const stMap = await fetchDocsMap<{ id: string; full_name: string }>(
        COLLECTIONS.PROFILES,
        rawRevs.map((r) => r.student_id)
      );
      setTeacherReviews(rawRevs.map((r) => ({ ...r, student: r.student_id ? stMap[r.student_id] ?? null : null })));
    } catch (error) {
      setTeacherReviews([]);
      Alert.alert("Availability unavailable", error instanceof Error ? error.message : "Please refresh and try again.");
    } finally {
      setAvailabilityLoadingTeacherId((current) => current === t.id ? null : current);
    }
  };

  const toggleFavorite = async (teacherId: string) => {
    if (!profile) return;
    const favRef = doc(firestoreDb, COLLECTIONS.FAVORITES, `${profile.id}_${teacherId}`);
    if (favorites.has(teacherId)) {
      await deleteDoc(favRef);
      setFavorites((prev) => {
        const next = new Set(prev);
        next.delete(teacherId);
        return next;
      });
    } else {
      await setDoc(favRef, {
        id: `${profile.id}_${teacherId}`,
        student_id: profile.id,
        teacher_id: teacherId,
        created_at: new Date().toISOString(),
      });
      setFavorites((prev) => new Set(prev).add(teacherId));
    }
  };

  const dateKey = slotDate.toISOString().slice(0, 10);
  const modalSlots = useMemo(() => {
    if (!modalTeacher) return [];
    return buildOpenSlotsForDate(dateKey, allAvail[modalTeacher.id] || [], allBusy[modalTeacher.id] || [], duration, selectedSubjectId);
  }, [allAvail, allBusy, dateKey, duration, modalTeacher, selectedSubjectId]);

  const effectiveSlotIso = useMemo(() => {
    if (modalSlots.some((s) => s.startIso === selectedSlotIso && s.isOpen)) return selectedSlotIso;
    return modalSlots.find((s) => s.isOpen)?.startIso ?? "";
  }, [modalSlots, selectedSlotIso]);

  const processPaymentForBooking = async (
    bookingObj: { id: string; booking_ref?: string },
    teacherName: string
  ) => {
    const providerLabel =
      payProvider === "razorpay" ? `RAZORPAY (${payMethod.toUpperCase()})` : payProvider.toUpperCase();

    const payRes = await callMentoraApi<{
      receipt_number?: string;
      payment?: { receipt_number?: string };
      testChallenge?: { paymentId: string; signature: string } | null;
      orderId?: string;
    }>("/api/payments/checkout", {
      method: "POST",
      body: JSON.stringify({
        bookingId: bookingObj.id,
        provider: payProvider,
        paymentMethod: payProvider === "stripe" ? "card" : payMethod,
        idempotencyKey: `expo_${bookingObj.id}_${Date.now()}`,
      }),
    });

    if (!payRes.ok) {
      setBookingOutcome({
        type: "payment_failed",
        bookingId: bookingObj.id,
        bookingRef: bookingObj.booking_ref || "MNT-RESERVED",
        teacherName,
        provider: providerLabel,
        errorMessage:
          payRes.data.error ||
          "Gateway authorization did not complete. Your slot reservation is still held safely for retry.",
      });
      return;
    }

    if (payProvider === "razorpay" && payRes.data.testChallenge && payRes.data.orderId) {
      const verRes = await callMentoraApi<{ payment?: { receipt_number?: string } }>(
        "/api/payments/razorpay/verify",
        {
          method: "POST",
          body: JSON.stringify({
            bookingId: bookingObj.id,
            razorpay_order_id: payRes.data.orderId,
            razorpay_payment_id: payRes.data.testChallenge.paymentId,
            razorpay_signature: payRes.data.testChallenge.signature,
            paymentMethod: payMethod,
          }),
        }
      );
      if (!verRes.ok) {
        setBookingOutcome({
          type: "payment_failed",
          bookingId: bookingObj.id,
          bookingRef: bookingObj.booking_ref || "MNT-RESERVED",
          teacherName,
          provider: providerLabel,
          errorMessage:
            verRes.data.error ||
            "Razorpay signature verification failed. Retry payment or switch to Stripe/Card.",
        });
        return;
      }
      setBookingOutcome({
        type: "success",
        bookingId: bookingObj.id,
        bookingRef: bookingObj.booking_ref || "MNT-RESERVED",
        teacherName,
        provider: providerLabel,
        receiptNumber: verRes.data.payment?.receipt_number,
      });
      setNotes("");
      load();
      return;
    }

    setBookingOutcome({
      type: "success",
      bookingId: bookingObj.id,
      bookingRef: bookingObj.booking_ref || "MNT-RESERVED",
      teacherName,
      provider: providerLabel,
      receiptNumber: payRes.data.payment?.receipt_number,
    });
    setNotes("");
    load();
  };

  const handleBookSession = async () => {
    if (!modalTeacher || !selectedSubjectId || !effectiveSlotIso) {
      Alert.alert("Select Slot", "Please select an open subject and time slot before booking.");
      return;
    }
    setBookingLoading(true);
    try {
      const bookingRes = await callMentoraApi<{ booking?: {
        id?: string;
        booking_ref?: string;
        subject_id?: string;
        group_session_id?: string | null;
        group_capacity?: number | null;
      } }>(
        "/api/bookings",
        {
          method: "POST",
          body: JSON.stringify({
            teacherId: modalTeacher.id,
            subjectId: selectedSubjectId,
            startAt: effectiveSlotIso,
            durationMinutes: duration,
            studentNotes: notes,
          }),
        }
      );

      const createdBooking = bookingRes.data.booking;
      if (!bookingRes.ok || !createdBooking?.id) {
        if (bookingRes.status === 409 || bookingRes.status === 400) {
          const latest = await callMentoraApi<{ busySlots?: BusyRange[] }>(
            `/api/teachers/${modalTeacher.id}/slots`
          ).catch(() => null);
          if (latest?.ok && Array.isArray(latest.data.busySlots)) {
            setAllBusy((prev) => ({ ...prev, [modalTeacher.id]: latest.data.busySlots! }));
          }
        }
        Alert.alert("Booking Conflict / Error", bookingRes.data.error || "Could not reserve slot.");
        return;
      }

      const bookingObj = {
        id: createdBooking.id,
        booking_ref: createdBooking.booking_ref,
      };
      const bookedStart = Date.parse(effectiveSlotIso);
      setAllBusy((prev) => ({
        ...prev,
        [modalTeacher.id]: [
          ...(prev[modalTeacher.id] || []),
          {
            start_at: effectiveSlotIso,
            end_at: new Date(bookedStart + duration * 60_000).toISOString(),
            status: "pending",
            teacher_id: modalTeacher.id,
            id: createdBooking.id,
            subject_id: createdBooking.subject_id || selectedSubjectId,
            group_session_id: createdBooking.group_session_id,
            group_capacity: createdBooking.group_capacity,
          },
        ],
      }));
      await processPaymentForBooking(bookingObj, modalTeacher.profiles?.full_name || "Educator");
    } finally {
      setBookingLoading(false);
    }
  };

  const handleRetryPayment = async () => {
    if (!bookingOutcome) return;
    setBookingLoading(true);
    try {
      await processPaymentForBooking(
        { id: bookingOutcome.bookingId, booking_ref: bookingOutcome.bookingRef },
        bookingOutcome.teacherName
      );
    } finally {
      setBookingLoading(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minCap = Number(minRate);
    const maxCap = Number(maxRate);
    const matched = teachers.filter((t) => {
      const name = (t.profiles?.full_name || "").toLowerCase();
      const qual = (t.primary_qualification || "").toLowerCase();
      const subjs = (t.teacher_subjects || []).map((ts) => ts.subjects?.name?.toLowerCase() ?? "").join(" ");
      if (q && !name.includes(q) && !t.headline.toLowerCase().includes(q) && !qual.includes(q) && !subjs.includes(q)) {
        return false;
      }
      if (qualFilter !== "all" && !qual.includes(qualFilter)) return false;
      if (modeFilter !== "all" && (t.teaching_mode || "online") !== modeFilter && t.teaching_mode !== "hybrid") return false;
      if (minRate && !Number.isNaN(minCap) && Number(t.hourly_rate) < minCap) return false;
      if (maxRate && !Number.isNaN(maxCap) && Number(t.hourly_rate) > maxCap) return false;
      if (Number(t.rating_avg) < minRating) return false;
      return true;
    });

    return [...matched].sort((a, b) => {
      if (sortBy === "price_asc") return Number(a.hourly_rate) - Number(b.hourly_rate);
      if (sortBy === "exp") return Number(b.years_experience) - Number(a.years_experience);
      return Number(b.rating_avg) - Number(a.rating_avg);
    });
  }, [maxRate, minRate, minRating, modeFilter, qualFilter, search, sortBy, teachers]);

  const activeSubjectRate = useMemo(() => {
    const match = modalTeacher?.teacher_subjects?.find((ts) => ts.subject_id === selectedSubjectId);
    return Number(match?.hourly_rate ?? modalTeacher?.hourly_rate ?? 40);
  }, [modalTeacher, selectedSubjectId]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        {/* Search & Price Range */}
        <View style={{ flexDirection: "row", gap: 6 }}>
          <View style={[styles.searchBox, { flex: 1, borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Search size={16} color={colors.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search name, subject, degree..."
              placeholderTextColor={colors.textMuted}
              style={{ flex: 1, color: colors.text, fontSize: 13 }}
            />
          </View>
          <TextInput
            value={minRate}
            onChangeText={setMinRate}
            placeholder="Min $"
            placeholderTextColor={colors.textMuted}
            keyboardType="numeric"
            style={[styles.rateBox, { borderColor: colors.border, backgroundColor: colors.surface, color: colors.text }]}
          />
          <TextInput
            value={maxRate}
            onChangeText={setMaxRate}
            placeholder="Max $"
            placeholderTextColor={colors.textMuted}
            keyboardType="numeric"
            style={[styles.rateBox, { borderColor: colors.border, backgroundColor: colors.surface, color: colors.text }]}
          />
        </View>

        {/* Qualification, Mode, Rating & Sort Chips */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {(
            [
              ["all", "All Quals"],
              ["ph.d", "Ph.D."],
              ["master", "Master's"],
              ["bachelor", "Bachelor's"],
            ] as const
          ).map(([val, label]) => (
            <Pressable
              key={val}
              onPress={() => setQualFilter(val)}
              style={[styles.chip, { borderColor: qualFilter === val ? colors.secondary : colors.border, backgroundColor: qualFilter === val ? colors.secondary : colors.surface }]}
            >
              <Text style={{ color: qualFilter === val ? "#FFFFFF" : colors.text, fontSize: 11, fontWeight: "700" }}>{label}</Text>
            </Pressable>
          ))}
          {(
            [
              ["all", "Any Mode"],
              ["online", "Online"],
              ["in_person", "In-person"],
              ["hybrid", "Hybrid"],
            ] as const
          ).map(([val, label]) => (
            <Pressable
              key={val}
              onPress={() => setModeFilter(val)}
              style={[styles.chip, { borderColor: modeFilter === val ? colors.purple : colors.border, backgroundColor: modeFilter === val ? colors.purple : colors.surface }]}
            >
              <Text style={{ color: modeFilter === val ? "#FFFFFF" : colors.text, fontSize: 11, fontWeight: "700" }}>{label}</Text>
            </Pressable>
          ))}
          <Pressable
            onPress={() => setMinRating(minRating === 4.5 ? 0 : 4.5)}
            style={[styles.chip, { borderColor: minRating >= 4.5 ? colors.warning : colors.border, backgroundColor: minRating >= 4.5 ? colors.warning : colors.surface }]}
          >
            <Text style={{ color: minRating >= 4.5 ? "#FFFFFF" : colors.text, fontSize: 11, fontWeight: "700" }}>4.5+ Stars</Text>
          </Pressable>
          {(
            [
              ["rating", "Sort: Rating"],
              ["price_asc", "Sort: Price"],
              ["exp", "Sort: Exp"],
            ] as const
          ).map(([val, label]) => (
            <Pressable
              key={val}
              onPress={() => setSortBy(val)}
              style={[styles.chip, { borderColor: sortBy === val ? colors.primary : colors.border, backgroundColor: sortBy === val ? colors.primary : colors.surface }]}
            >
              <Text style={{ color: sortBy === val ? "#FFFFFF" : colors.text, fontSize: 11, fontWeight: "700" }}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {filtered.length === 0 ? (
          <Card style={{ gap: 10 }}>
            <EmptyBox
              title="No teachers found"
              subtitle="No verified educators match your search, rate range, or mode filters right now."
            />
            <PrimaryButton title="Reset All Filters" onPress={resetFilters} variant="outline" />
          </Card>
        ) : (
          filtered.map((t) => {
            const isFav = favorites.has(t.id);
            const openRules = (allAvail[t.id] || []).filter((r) => !r.is_blocked);
            return (
              <Card key={t.id}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                  <View style={{ flexDirection: "row", gap: 10, flex: 1 }}>
                    {t.profiles?.avatar_url ? (
                      <Image source={{ uri: t.profiles.avatar_url }} style={styles.avatarImg} />
                    ) : (
                      <View style={[styles.avatarFallback, { backgroundColor: colors.primary }]}>
                        <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 16 }}>
                          {(t.profiles?.full_name || "T").charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800" }}>
                        {t.profiles?.full_name || "Verified Educator"}
                      </Text>
                      <Text style={{ color: colors.secondary, fontSize: 12, fontWeight: "600" }}>
                        {t.primary_qualification || t.headline}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                        {t.years_experience} yrs exp • {(t.teaching_mode || "online").replace("_", " ")} •{" "}
                        {openRules.length > 0 ? "Schedule published" : "Flexible slots"}
                      </Text>
                    </View>
                  </View>
                  <Pressable onPress={() => toggleFavorite(t.id)} style={{ padding: 4 }}>
                    <Heart size={20} color={isFav ? colors.error : colors.textMuted} fill={isFav ? colors.error : "none"} />
                  </Pressable>
                </View>

                <Text numberOfLines={2} style={{ color: colors.textMuted, fontSize: 12, marginTop: 8 }}>
                  {t.bio || t.headline}
                </Text>

                {t.teacher_subjects && t.teacher_subjects.length > 0 && (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                    {t.teacher_subjects.slice(0, 3).map((ts) => (
                      <View key={ts.id} style={{ backgroundColor: `${colors.secondary}18`, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                        <Text style={{ color: colors.secondary, fontSize: 11, fontWeight: "700" }}>{ts.subjects?.name}</Text>
                      </View>
                    ))}
                  </View>
                )}

                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Star size={14} color={colors.warning} fill={colors.warning} />
                      <Text style={{ color: colors.text, fontSize: 12, fontWeight: "700" }}>
                        {Number(t.rating_avg).toFixed(1)} ({t.review_count})
                      </Text>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <ShieldCheck size={14} color={colors.success} />
                      <Text style={{ color: colors.success, fontSize: 12, fontWeight: "700" }}>Verified</Text>
                    </View>
                  </View>
                  <Text style={{ color: colors.secondary, fontSize: 16, fontWeight: "800" }}>
                    ₹{Number(t.hourly_rate).toFixed(0)}/session
                  </Text>
                </View>

                <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                  <PrimaryButton title="View Profile" onPress={() => openTeacherModal(t, "profile")} variant="outline" style={{ flex: 1 }} />
                  <PrimaryButton title="Book Session" onPress={() => openTeacherModal(t, "book")} style={{ flex: 1 }} />
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      <Modal visible={Boolean(modalTeacher)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <ScrollView contentContainerStyle={{ gap: 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ color: colors.text, fontSize: 18, fontWeight: "800", flex: 1 }}>
                  {modalTeacher?.profiles?.full_name}
                </Text>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <Pressable onPress={() => setModalMode("profile")} style={[styles.chip, { borderColor: modalMode === "profile" ? colors.secondary : colors.border, backgroundColor: modalMode === "profile" ? colors.secondary : "transparent" }]}>
                    <Text style={{ color: modalMode === "profile" ? "#FFFFFF" : colors.text, fontSize: 11, fontWeight: "700" }}>Profile</Text>
                  </Pressable>
                  <Pressable onPress={() => setModalMode("book")} style={[styles.chip, { borderColor: modalMode === "book" ? colors.secondary : colors.border, backgroundColor: modalMode === "book" ? colors.secondary : "transparent" }]}>
                    <Text style={{ color: modalMode === "book" ? "#FFFFFF" : colors.text, fontSize: 11, fontWeight: "700" }}>Book</Text>
                  </Pressable>
                </View>
              </View>

              {modalMode === "profile" ? (
                <>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Award size={14} color={colors.purple} />
                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>{modalTeacher?.primary_qualification || "Verified Degree"}</Text>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Globe2 size={14} color={colors.secondary} />
                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>{(modalTeacher?.languages || ["English"]).join(", ")}</Text>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Monitor size={14} color={colors.cyan} />
                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>{(modalTeacher?.teaching_mode || "online").replace("_", " ")}</Text>
                    </View>
                  </View>

                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>Biography</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>{modalTeacher?.bio || modalTeacher?.headline}</Text>

                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>Teaching Methodology</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                    {modalTeacher?.teaching_methodology || "Diagnostic baseline -> interactive guided mastery -> personalized homework feedback."}
                  </Text>

                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>Reviews ({teacherReviews.length})</Text>
                  {teacherReviews.length === 0 ? (
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>No reviews yet.</Text>
                  ) : (
                    teacherReviews.slice(0, 3).map((r) => (
                      <View key={r.id} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10 }}>
                        <Text style={{ color: colors.text, fontWeight: "700", fontSize: 12 }}>{r.student?.full_name || "Student"} • {r.rating}★</Text>
                        <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>{r.comment}</Text>
                      </View>
                    ))
                  )}

                  <PrimaryButton title="Book Now →" onPress={() => setModalMode("book")} />
                </>
              ) : (
                <>
                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>Step 1 — Choose Subject</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {(modalTeacher?.teacher_subjects?.length
                      ? modalTeacher.teacher_subjects.map((ts) => ({ id: ts.subject_id, name: ts.subjects?.name || "Subject" }))
                      : subjects
                    ).map((s) => (
                      <Pressable
                        key={s.id}
                        onPress={() => setSelectedSubjectId(s.id)}
                        style={[styles.chip, { borderColor: selectedSubjectId === s.id ? colors.secondary : colors.border, backgroundColor: selectedSubjectId === s.id ? `${colors.secondary}20` : "transparent" }]}
                      >
                        <Text style={{ color: colors.text, fontSize: 12, fontWeight: "600" }}>{s.name}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>

                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>Step 2 — Select Date</Text>
                  <PrimaryButton title={`Date: ${dateKey}`} onPress={() => setShowDatePicker(true)} variant="outline" />
                  {showDatePicker && (
                    <DateTimePicker
                      value={slotDate}
                      mode="date"
                      minimumDate={new Date()}
                      onChange={(_e, picked) => {
                        if (Platform.OS !== "ios") setShowDatePicker(false);
                        if (picked) {
                          setSlotDate(picked);
                          setSelectedSlotIso("");
                        }
                      }}
                    />
                  )}

                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>Step 3 — Duration</Text>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {[30, 45, 60, 90].map((m) => (
                      <Pressable
                        key={m}
                        onPress={() => {
                          setDuration(m);
                          setSelectedSlotIso("");
                        }}
                        style={[styles.chip, { flex: 1, alignItems: "center", borderColor: duration === m ? colors.secondary : colors.border, backgroundColor: duration === m ? colors.secondary : "transparent" }]}
                      >
                        <Text style={{ color: duration === m ? "#FFFFFF" : colors.text, fontWeight: "700", fontSize: 12 }}>{m}m</Text>
                      </Pressable>
                    ))}
                  </View>

                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>Step 4 — Open Time Slots (Local & UTC)</Text>
                  {modalSlots.some((s) => s.isOpen) ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      {modalSlots.map((slot) => (
                        <Pressable
                          key={slot.startIso}
                          disabled={!slot.isOpen}
                          onPress={() => setSelectedSlotIso(slot.startIso)}
                          style={[
                            styles.chip,
                            {
                              borderColor: !slot.isOpen ? colors.border : effectiveSlotIso === slot.startIso ? colors.secondary : colors.border,
                              backgroundColor: !slot.isOpen ? colors.surfaceVariant : effectiveSlotIso === slot.startIso ? colors.secondary : "transparent",
                              opacity: slot.isOpen ? 1 : 0.45,
                            },
                          ]}
                        >
                          <Text style={{ color: slot.isOpen && effectiveSlotIso === slot.startIso ? "#FFFFFF" : colors.text, fontSize: 11, fontWeight: "700" }}>
                            {slot.isOpen
                              ? slot.groupSeatsLeft !== undefined
                                ? `${slot.label} • ${slot.groupSeatsLeft} seats left`
                                : slot.label
                              : `${slot.label.split(" ")[0]} (${slot.reason})`}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : (
                    <Text style={{ color: colors.error, fontSize: 12 }}>No available slots on {dateKey}. Choose another date.</Text>
                  )}

                  <TextInput
                    value={notes}
                    onChangeText={setNotes}
                    placeholder="Learning goals or session notes..."
                    placeholderTextColor={colors.textMuted}
                    style={[styles.notesInput, { color: colors.text, borderColor: colors.border }]}
                  />

                  <Text style={{ color: colors.text, fontWeight: "700", marginTop: 6 }}>Payment Gateway (Test Mode)</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {(["razorpay", "stripe", "sandbox"] as const).map((prov) => (
                      <Pressable
                        key={prov}
                        onPress={() => setPayProvider(prov)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 8,
                          backgroundColor: payProvider === prov ? colors.primary : colors.surfaceVariant,
                        }}
                      >
                        <Text style={{ color: payProvider === prov ? "#FFFFFF" : colors.text, fontSize: 12, fontWeight: "700" }}>
                          {prov === "razorpay" ? "Razorpay (INR)" : prov === "stripe" ? "Stripe (USD)" : "Sandbox"}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  {payProvider === "razorpay" && (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      {(["upi", "card", "netbanking"] as const).map((m) => (
                        <Pressable
                          key={m}
                          onPress={() => setPayMethod(m)}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderColor: payMethod === m ? colors.primary : colors.border,
                          }}
                        >
                          <Text style={{ color: colors.text, fontSize: 11, fontWeight: "700", textTransform: "uppercase" }}>
                            {m}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}

                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <Text style={{ color: colors.textMuted, fontSize: 11, flex: 1 }}>
                      Cancellation policy: 100% refund &ge;24h, 50% refund 2–24h, 0% &lt;2h.
                    </Text>
                    <Pressable onPress={() => setShowPolicyModal(true)}>
                      <Text style={{ color: colors.secondary, fontSize: 11, fontWeight: "700" }}>Full Policy</Text>
                    </Pressable>
                  </View>

                  {bookingOutcome?.type === "payment_failed" ? (
                    <Card style={{ borderColor: colors.error, backgroundColor: `${colors.error}10`, gap: 8 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <AlertTriangle size={18} color={colors.error} />
                        <Text style={{ color: colors.error, fontWeight: "800", fontSize: 14 }}>
                          Payment Failed — Retry &amp; Recovery
                        </Text>
                      </View>
                      <Text style={{ color: colors.text, fontSize: 12, lineHeight: 18 }}>
                        {bookingOutcome.errorMessage}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: "700" }}>
                        Preserved Reference: {bookingOutcome.bookingRef} • Choose Razorpay/Stripe above and retry:
                      </Text>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <PrimaryButton
                          title="Retry Payment"
                          onPress={handleRetryPayment}
                          loading={bookingLoading}
                          style={{ flex: 1 }}
                        />
                        <PrimaryButton
                          title="My Schedule"
                          onPress={() => {
                            setBookingOutcome(null);
                            setModalTeacher(null);
                            router.push("/(student)/schedule");
                          }}
                          variant="outline"
                          style={{ flex: 1 }}
                        />
                      </View>
                    </Card>
                  ) : bookingOutcome?.type === "success" ? (
                    <Card style={{ borderColor: colors.success, backgroundColor: `${colors.success}10`, gap: 8 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <CheckCircle2 size={18} color={colors.success} />
                        <Text style={{ color: colors.success, fontWeight: "800", fontSize: 14 }}>
                          Booking Successful &amp; Paid
                        </Text>
                      </View>
                      <Text style={{ color: colors.text, fontSize: 12, lineHeight: 18 }}>
                        Reference: {bookingOutcome.bookingRef}{"\n"}
                        Educator: {bookingOutcome.teacherName}{"\n"}
                        Gateway: {bookingOutcome.provider} • Receipt: {bookingOutcome.receiptNumber || "Generated"}
                      </Text>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <PrimaryButton
                          title="Go to Schedule"
                          onPress={() => {
                            setBookingOutcome(null);
                            setModalTeacher(null);
                            router.push("/(student)/schedule");
                          }}
                          style={{ flex: 1 }}
                        />
                        <PrimaryButton
                          title="Cancel Policy"
                          onPress={() => setShowPolicyModal(true)}
                          variant="outline"
                          style={{ flex: 1 }}
                        />
                      </View>
                    </Card>
                  ) : (
                    <PrimaryButton
                      title={`Confirm & Pay ₹${((activeSubjectRate * duration) / 60).toFixed(2)} INR`}
                      onPress={handleBookSession}
                      loading={bookingLoading}
                      disabled={!effectiveSlotIso || availabilityLoadingTeacherId === modalTeacher?.id}
                    />
                  )}
                </>
              )}

              <PrimaryButton
                title="Close"
                onPress={() => {
                  setBookingOutcome(null);
                  setModalTeacher(null);
                }}
                variant="outline"
              />
            </ScrollView>
          </View>
        </View>
      </Modal>

      <LegalHelpModal
        visible={showPolicyModal}
        initialTab={2}
        onClose={() => setShowPolicyModal(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, height: 42 },
  rateBox: { width: 64, borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, height: 42, fontSize: 12 },
  avatarImg: { width: 46, height: 46, borderRadius: 14 },
  avatarFallback: { width: 46, height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(7,11,20,0.65)", justifyContent: "flex-end" },
  modalCard: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: "90%" },
  chip: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  notesInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
});
