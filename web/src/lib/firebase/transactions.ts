import crypto from "node:crypto";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import type { Auth } from "firebase-admin/auth";
import { COLLECTIONS } from "./collections";
import { calculateCancellationPolicy } from "@/lib/booking/slots";
import type {
  AccountStatus,
  AvailabilitySlot,
  Booking,
  BookingStatus,
  Payment,
  Profile,
  SubscriptionPlan,
  TeacherProfile,
  VerificationStatus,
} from "@/types/database";

export class DomainTransactionError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "DomainTransactionError";
    this.statusCode = statusCode;
  }
}

interface LockSlotEntry {
  booking_id: string;
  student_id?: string;
  start_at: string;
  end_at: string;
  status: string;
  subject_id?: string;
  group_session_id?: string | null;
  group_capacity?: number | null;
}

const ACTIVE_LOCK_STATUSES = new Set<string>(["pending", "confirmed", "rescheduled"]);

/**
 * Generates YYYY-MM-DD UTC date keys spanned by [startIso, endIso].
 */
export function getUtcDateKeysInRange(startIso: string, endIso: string): string[] {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return [];
  }
  const keys = new Set<string>();
  const dayStart = new Date(startMs);
  dayStart.setUTCHours(0, 0, 0, 0);
  const lastDay = new Date(endMs - 1);
  lastDay.setUTCHours(0, 0, 0, 0);

  for (let d = dayStart.getTime(); d <= lastDay.getTime(); d += 86_400_000) {
    keys.add(new Date(d).toISOString().slice(0, 10));
  }
  return Array.from(keys);
}

export function intervalsOverlap(
  aStartIso: string,
  aEndIso: string,
  bStartIso: string,
  bEndIso: string
): boolean {
  const aStart = new Date(aStartIso).getTime();
  const aEnd = new Date(aEndIso).getTime();
  const bStart = new Date(bStartIso).getTime();
  const bEnd = new Date(bEndIso).getTime();
  return aStart < bEnd && aEnd > bStart;
}

function generateBookingRef(): string {
  const year = new Date().getUTCFullYear();
  const code = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `MNT-${year}-${code}`;
}

export async function appendAuditLogTx(
  tx: Transaction,
  db: Firestore,
  payload: {
    actor_id: string | null;
    actor_role: string | null;
    action: string;
    entity_type: string;
    entity_id: string | null;
    new_data?: Record<string, unknown> | null;
  }
) {
  const ref = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
  tx.set(ref, {
    id: ref.id,
    actor_id: payload.actor_id,
    actor_role: payload.actor_role,
    action: payload.action,
    entity_type: payload.entity_type,
    entity_id: payload.entity_id,
    new_data: payload.new_data ?? null,
    created_at: new Date().toISOString(),
  });
}

export async function createNotificationTx(
  tx: Transaction,
  db: Firestore,
  payload: {
    user_id: string;
    title: string;
    body: string;
    type: string;
    action_url?: string | null;
  }
) {
  const ref = db.collection(COLLECTIONS.NOTIFICATIONS).doc();
  tx.set(ref, {
    id: ref.id,
    user_id: payload.user_id,
    title: payload.title,
    body: payload.body,
    type: payload.type,
    action_url: payload.action_url ?? null,
    is_read: false,
    created_at: new Date().toISOString(),
  });
}

/**
 * Ensures deterministic 1-to-1 conversation + conversation_participants documents.
 */
export function buildConversationId(studentId: string, teacherId: string, bookingId?: string | null): string {
  return bookingId
    ? `conv_${studentId}_${teacherId}_booking_${bookingId}`
    : `conv_${studentId}_${teacherId}`;
}

async function ensureConversationInTx(
  tx: Transaction,
  db: Firestore,
  studentId: string,
  teacherId: string,
  bookingId: string | null
) {
  const convId = buildConversationId(studentId, teacherId, bookingId);
  const convRef = db.collection(COLLECTIONS.CONVERSATIONS).doc(convId);
  const participantRefs = [studentId, teacherId].map((uid) =>
    db.collection(COLLECTIONS.CONVERSATION_PARTICIPANTS).doc(`${convId}_${uid}`)
  );
  const [convSnap, studentParticipantSnap, teacherParticipantSnap] = await Promise.all([
    tx.get(convRef),
    tx.get(participantRefs[0]),
    tx.get(participantRefs[1]),
  ]);
  const now = new Date().toISOString();

  if (!convSnap.exists) {
    tx.set(convRef, {
      id: convId,
      student_id: studentId,
      teacher_id: teacherId,
      booking_id: bookingId,
      last_message_at: now,
      last_message_preview: "Session confirmed — start chatting here.",
      chat_locked: false,
      created_at: now,
      updated_at: now,
    });
  }

  const participants = [
    [studentId, "student"],
    [teacherId, "teacher"],
  ] as const;
  const participantSnapshots = [studentParticipantSnap, teacherParticipantSnap];
  participants.forEach(([uid, role], index) => {
    const partRef = participantRefs[index];
    const partSnap = participantSnapshots[index];
    if (!partSnap.exists) {
      tx.set(partRef, {
        id: `${convId}_${uid}`,
        conversation_id: convId,
        user_id: uid,
        role,
        joined_at: now,
        last_read_at: null,
        typing_at: null,
      });
    }
  });

  return convId;
}

/**
 * Validates and reserves an exclusive slot inside Firestore transaction using `booking_locks`.
 */
export async function createBookingAtomic(
  db: Firestore,
  params: {
    studentId: string;
    teacherId: string;
    subjectId: string;
    startAt: string;
    endAt: string;
    studentNotes?: string;
    requireVerifiedTeacher?: boolean;
  }
) {
  const { studentId, teacherId, subjectId, startAt, endAt, studentNotes = "" } = params;
  if (studentId === teacherId) {
    throw new DomainTransactionError("You cannot book a session with yourself.", 400);
  }

  const startMs = new Date(startAt).getTime();
  const endMs = new Date(endAt).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    throw new DomainTransactionError("Valid startAt and endAt timestamps in the future are required.", 400);
  }
  if (startMs < Date.now() - 60_000) {
    throw new DomainTransactionError("Cannot book a time slot in the past.", 400);
  }

  const durationMinutes = Math.round((endMs - startMs) / 60_000);
  if (durationMinutes < 15 || durationMinutes > 240) {
    throw new DomainTransactionError("Session duration must be between 15 and 240 minutes.", 400);
  }

  const dayKeys = getUtcDateKeysInRange(startAt, endAt);
  if (dayKeys.length === 0) {
    throw new DomainTransactionError("Invalid session date range.", 400);
  }

  // Fetch teacher_subjects rate outside or inside transaction
  const tsSnap = await db
    .collection(COLLECTIONS.TEACHER_SUBJECTS)
    .where("teacher_id", "==", teacherId)
    .where("subject_id", "==", subjectId)
    .where("is_active", "==", true)
    .limit(1)
    .get();

  const availSnap = await db
    .collection(COLLECTIONS.AVAILABILITY)
    .where("teacher_id", "==", teacherId)
    .get();

  const normalizedStartAt = new Date(startMs).toISOString();
  const normalizedEndAt = new Date(endMs).toISOString();
  let groupAvailabilityRule: AvailabilitySlot | undefined;

  const startDateObj = new Date(startMs);
  const startIsoDate = startDateObj.toISOString().slice(0, 10);
  const startMinutes = startDateObj.getUTCHours() * 60 + startDateObj.getUTCMinutes();
  const endDateObj = new Date(endMs);
  const endMinutes = endDateObj.getUTCHours() * 60 + endDateObj.getUTCMinutes();
  const dayOfWeek = startDateObj.getUTCDay();

  // Check teacher-configured availability if teacher has defined recurring/specific rules
  if (!availSnap.empty) {
    const slots = availSnap.docs.map((d) => d.data());
    const parseHm = (hm: string) => {
      const [h, m] = String(hm).split(":").map(Number);
      return (h || 0) * 60 + (m || 0);
    };

    const blocked = slots.some(
      (s) =>
        s.is_blocked === true &&
        ((s.specific_date && s.specific_date === startIsoDate) ||
          (s.is_recurring && s.day_of_week === dayOfWeek)) &&
        startMinutes < parseHm(s.end_time) &&
        endMinutes > parseHm(s.start_time)
    );
    if (blocked) {
      throw new DomainTransactionError("Selected slot is marked unavailable by the teacher.", 409);
    }

    const activeWindows = slots.filter(
      (s) =>
        !s.is_blocked &&
        ((s.specific_date && s.specific_date === startIsoDate) ||
          (s.is_recurring && s.day_of_week === dayOfWeek))
    );

    if (activeWindows.length > 0) {
      const fitsWindow = activeWindows.some(
        (w) => startMinutes >= parseHm(w.start_time) && endMinutes <= parseHm(w.end_time)
      );
      if (!fitsWindow) {
        throw new DomainTransactionError("Requested time falls outside the teacher's available windows.", 409);
      }
      groupAvailabilityRule = activeWindows.find((window) =>
        window.is_group_session === true &&
        startMinutes >= parseHm(window.start_time) &&
        endMinutes <= parseHm(window.end_time)
      ) as AvailabilitySlot | undefined;
    }
  }

  const groupSessionId = groupAvailabilityRule
    ? `grp_${crypto.createHash("sha256").update(
        `${teacherId}|${subjectId}|${normalizedStartAt}|${normalizedEndAt}`
      ).digest("hex").slice(0, 24)}`
    : null;
  const groupCapacity = groupSessionId
    ? Math.min(30, Math.max(2, Number(groupAvailabilityRule?.group_capacity) || 10))
    : null;

  return await db.runTransaction(async (tx) => {
    const teacherRef = db.collection(COLLECTIONS.TEACHER_PROFILES).doc(teacherId);
    const teacherProfileSnap = await tx.get(teacherRef);
    const subjectRef = db.collection(COLLECTIONS.SUBJECTS).doc(subjectId);
    const subjectSnap = await tx.get(subjectRef);
    const settingsRef = db.collection(COLLECTIONS.SYSTEM_SETTINGS).doc("platform_commission");
    const settingsSnap = await tx.get(settingsRef);

    if (!teacherProfileSnap.exists) {
      throw new DomainTransactionError("Selected teacher profile was not found.", 404);
    }
    const teacherData = teacherProfileSnap.data() as TeacherProfile;
    if (params.requireVerifiedTeacher !== false && teacherData.verification_status !== "approved") {
      throw new DomainTransactionError("Only verified approved teachers can accept bookings.", 403);
    }
    if (!subjectSnap.exists) {
      throw new DomainTransactionError("Selected subject does not exist.", 404);
    }

    const lockRefs = dayKeys.map((day) =>
      db.collection(COLLECTIONS.BOOKING_LOCKS).doc(`${teacherId}_${day}`)
    );
    const lockSnaps = await Promise.all(lockRefs.map((ref) => tx.get(ref)));

    const allActiveSlots = lockSnaps.flatMap((snap) =>
      ((snap.data()?.active_slots as LockSlotEntry[] | undefined) ?? [])
        .filter((slot) => ACTIVE_LOCK_STATUSES.has(slot.status))
    );
    const overlappingSlots = allActiveSlots.filter((slot) =>
      intervalsOverlap(normalizedStartAt, normalizedEndAt, slot.start_at, slot.end_at)
    );
    if (overlappingSlots.some((slot) => slot.student_id === studentId)) {
      throw new DomainTransactionError("You already have a booking during this time.", 409);
    }
    if (overlappingSlots.length > 0) {
      const canJoinGroup = Boolean(groupSessionId) && overlappingSlots.every((slot) =>
        slot.group_session_id === groupSessionId &&
        slot.subject_id === subjectId &&
        slot.start_at === normalizedStartAt &&
        slot.end_at === normalizedEndAt
      );
      if (!canJoinGroup) {
        throw new DomainTransactionError(
          "This slot is already reserved. Select an open time or the same course's available group class.",
          409
        );
      }
    }
    if (groupSessionId) {
      const enrolledIds = new Set(
        allActiveSlots
          .filter((slot) => slot.group_session_id === groupSessionId)
          .map((slot) => slot.booking_id)
      );
      if (enrolledIds.size >= (groupCapacity ?? 10)) {
        throw new DomainTransactionError("This group class is full. Please choose another time.", 409);
      }
    }

    const teacherSubject = tsSnap.empty ? null : tsSnap.docs[0];
    const hourlyRate = Number(
      teacherSubject?.data()?.hourly_rate ?? teacherData.hourly_rate ?? 25
    );
    const totalAmount = Number(((hourlyRate * durationMinutes) / 60).toFixed(2));
    const commissionPercent = Number(
      settingsSnap.data()?.value?.percent ?? teacherData.commission_rate ?? 15
    );
    const platformFee = Number(((totalAmount * commissionPercent) / 100).toFixed(2));
    const teacherNetAmount = Number((totalAmount - platformFee).toFixed(2));
    const now = new Date().toISOString();

    const bookingRefDoc = db.collection(COLLECTIONS.BOOKINGS).doc();
    const bookingRefCode = generateBookingRef();

    await ensureConversationInTx(tx, db, studentId, teacherId, bookingRefDoc.id);

    const bookingDoc: Omit<Booking, "subjects" | "student" | "teacher" | "booking_events"> & {
      updated_at: string;
    } = {
      id: bookingRefDoc.id,
      booking_ref: bookingRefCode,
      student_id: studentId,
      teacher_id: teacherId,
      subject_id: subjectId,
      teacher_subject_id: teacherSubject?.id ?? null,
      start_at: normalizedStartAt,
      end_at: normalizedEndAt,
      duration_minutes: durationMinutes,
      status: "pending",
      hourly_rate: hourlyRate,
      total_amount: totalAmount,
      platform_fee: platformFee,
      teacher_net_amount: teacherNetAmount,
      currency: teacherData.currency || "INR",
      student_notes: String(studentNotes || "").trim(),
      teacher_notes: "",
      cancellation_reason: null,
      cancellation_policy_applied: null,
      refund_amount: 0,
      cancelled_at: null,
      meeting_room_id: groupSessionId
        ? `mentora-${groupSessionId.slice("grp_".length)}`
        : `mentora-${bookingRefDoc.id.slice(0, 12)}`,
      group_session_id: groupSessionId,
      group_capacity: groupCapacity,
      created_at: now,
      updated_at: now,
    };

    tx.set(bookingRefDoc, bookingDoc);

    // Update lock documents atomically
    lockRefs.forEach((lockRef, idx) => {
      const currentSlots =
        (lockSnaps[idx].data()?.active_slots as LockSlotEntry[] | undefined) ?? [];
      tx.set(
        lockRef,
        {
          teacher_id: teacherId,
          date_utc: dayKeys[idx],
          active_slots: [
            ...currentSlots,
            {
              booking_id: bookingRefDoc.id,
              student_id: studentId,
              start_at: bookingDoc.start_at,
              end_at: bookingDoc.end_at,
              status: "pending",
              subject_id: subjectId,
              group_session_id: groupSessionId,
              group_capacity: groupCapacity,
            },
          ],
          updated_at: now,
        },
        { merge: true }
      );
    });

    // Pending payment row prepared for checkout
    const payRef = db.collection(COLLECTIONS.PAYMENTS).doc(`pay_${bookingRefDoc.id}`);
    tx.set(payRef, {
      id: payRef.id,
      booking_id: bookingRefDoc.id,
      student_id: studentId,
      teacher_id: teacherId,
      amount: totalAmount,
      platform_fee: platformFee,
      teacher_payout: teacherNetAmount,
      currency: bookingDoc.currency,
      provider: "razorpay",
      payment_method: "pending",
      provider_order_id: null,
      provider_payment_id: null,
      idempotency_key: `init_${bookingRefDoc.id}`,
      receipt_number: null,
      verified_via: "pending",
      failure_reason: null,
      status: "pending",
      paid_at: null,
      created_at: now,
      updated_at: now,
    });

    // Booking event
    const eventRef = db.collection(COLLECTIONS.BOOKING_EVENTS).doc();
    tx.set(eventRef, {
      id: eventRef.id,
      booking_id: bookingRefDoc.id,
      student_id: studentId,
      teacher_id: teacherId,
      actor_id: studentId,
      actor_role: "student",
      event_type: "created",
      from_status: null,
      to_status: "pending",
      note: `Booking ${bookingRefCode} requested for ${durationMinutes} min.`,
      created_at: now,
    });

    // Notify teacher
    await createNotificationTx(tx, db, {
      user_id: teacherId,
      title: `New Booking Request (${bookingRefCode})`,
      body: `A student requested a ${durationMinutes}-minute session on ${bookingDoc.start_at.slice(0, 10)}.`,
      type: "booking",
      action_url: "/teacher/requests",
    });

    await appendAuditLogTx(tx, db, {
      actor_id: studentId,
      actor_role: "student",
      action: "booking.created",
      entity_type: "booking",
      entity_id: bookingRefDoc.id,
      new_data: {
        booking_ref: bookingRefCode,
        teacher_id: teacherId,
        start_at: bookingDoc.start_at,
        end_at: bookingDoc.end_at,
      },
    });

    return bookingDoc;
  });
}

function updateSlotInLockDocsTx(
  tx: Transaction,
  db: Firestore,
  teacherId: string,
  dayKeys: string[],
  lockSnaps: FirebaseFirestore.DocumentSnapshot[],
  bookingId: string,
  newSlot: LockSlotEntry | null
) {
  const now = new Date().toISOString();
  dayKeys.forEach((day, idx) => {
    const lockRef = db.collection(COLLECTIONS.BOOKING_LOCKS).doc(`${teacherId}_${day}`);
    const existing = ((lockSnaps[idx].data()?.active_slots as LockSlotEntry[] | undefined) ?? []).filter(
      (s) => s.booking_id !== bookingId
    );
    const updated = newSlot && ACTIVE_LOCK_STATUSES.has(newSlot.status) ? [...existing, newSlot] : existing;
    tx.set(
      lockRef,
      {
        teacher_id: teacherId,
        date_utc: day,
        active_slots: updated,
        updated_at: now,
      },
      { merge: true }
    );
  });
}

export async function respondBookingAtomic(
  db: Firestore,
  params: {
    bookingId: string;
    teacherId: string;
    action: "confirm" | "reject";
    note?: string;
  }
) {
  const { bookingId, teacherId, action, note = "" } = params;
  const bookingRef = db.collection(COLLECTIONS.BOOKINGS).doc(bookingId);

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(bookingRef);
    if (!snap.exists) {
      throw new DomainTransactionError("Booking not found.", 404);
    }
    const booking = snap.data() as Booking;
    if (booking.teacher_id !== teacherId) {
      throw new DomainTransactionError("Forbidden: only the assigned teacher can respond.", 403);
    }
    if (!["pending", "rescheduled"].includes(booking.status)) {
      throw new DomainTransactionError(`Cannot ${action} a booking in '${booking.status}' status.`, 400);
    }

    const dayKeys = getUtcDateKeysInRange(booking.start_at, booking.end_at);
    const lockSnaps = await Promise.all(
      dayKeys.map((day) => tx.get(db.collection(COLLECTIONS.BOOKING_LOCKS).doc(`${teacherId}_${day}`)))
    );

    const subjectSnap = await tx.get(db.collection(COLLECTIONS.SUBJECTS).doc(booking.subject_id));
    const subjectName = String(subjectSnap.data()?.name || "Mentora Live Session");
    const now = new Date().toISOString();
    const nextStatus: BookingStatus = action === "confirm" ? "confirmed" : "rejected";

    const convId =
      action === "confirm"
        ? await ensureConversationInTx(tx, db, booking.student_id, booking.teacher_id, bookingId)
        : null;

    if (action === "confirm") {
      const classRef = db.collection(COLLECTIONS.CLASSES).doc(`cls_${bookingId}`);
      const roomCode = booking.meeting_room_id || `mentora-${bookingId.slice(0, 12)}`;
      const jitsiDomain = process.env.NEXT_PUBLIC_JITSI_DOMAIN || "meet.jit.si";
      tx.set(
        classRef,
        {
          id: classRef.id,
          booking_id: bookingId,
          teacher_id: booking.teacher_id,
          student_id: booking.student_id,
          subject_id: booking.subject_id,
          title: `${subjectName} — Live Mentorship`,
          meeting_provider: "jitsi",
          meeting_url: `https://${jitsiDomain}/${roomCode}`,
          room_code: roomCode,
          group_session_id: booking.group_session_id ?? null,
          scheduled_start: booking.start_at,
          scheduled_end: booking.end_at,
          actual_start: null,
          actual_end: null,
          status: "scheduled",
          session_summary: "",
          created_at: now,
          updated_at: now,
        },
        { merge: true }
      );
    }

    tx.update(bookingRef, {
      status: nextStatus,
      teacher_notes: note.trim() || booking.teacher_notes || "",
      updated_at: now,
    });

    updateSlotInLockDocsTx(
      tx,
      db,
      teacherId,
      dayKeys,
      lockSnaps,
      bookingId,
      nextStatus === "confirmed"
        ? {
            booking_id: bookingId,
            student_id: booking.student_id,
            start_at: booking.start_at,
            end_at: booking.end_at,
            status: "confirmed",
            subject_id: booking.subject_id,
            group_session_id: booking.group_session_id ?? null,
            group_capacity: booking.group_capacity ?? null,
          }
        : null
    );

    const evRef = db.collection(COLLECTIONS.BOOKING_EVENTS).doc();
    tx.set(evRef, {
      id: evRef.id,
      booking_id: bookingId,
      student_id: booking.student_id,
      teacher_id: booking.teacher_id,
      actor_id: teacherId,
      actor_role: "teacher",
      event_type: nextStatus,
      from_status: booking.status,
      to_status: nextStatus,
      note: note.trim() || (action === "confirm" ? "Confirmed by teacher." : "Declined by teacher."),
      metadata: convId ? { conversation_id: convId } : {},
      created_at: now,
    });

    await createNotificationTx(tx, db, {
      user_id: booking.student_id,
      title:
        action === "confirm"
          ? `Session Confirmed (${booking.booking_ref || bookingId.slice(0, 8)})`
          : `Booking Declined (${booking.booking_ref || bookingId.slice(0, 8)})`,
      body:
        action === "confirm"
          ? "Your teacher confirmed your session. You can now chat and prepare for class."
          : `Teacher declined this request${note.trim() ? `: ${note.trim()}` : "."}`,
      type: "booking",
      action_url: "/student/bookings",
    });

    await appendAuditLogTx(tx, db, {
      actor_id: teacherId,
      actor_role: "teacher",
      action: `booking.${nextStatus}`,
      entity_type: "booking",
      entity_id: bookingId,
      new_data: { status: nextStatus, note },
    });

    return { ...booking, status: nextStatus, teacher_notes: note.trim() || booking.teacher_notes };
  });
}

export async function cancelBookingAtomic(
  db: Firestore,
  params: {
    bookingId: string;
    actorId: string;
    actorRole: "student" | "teacher" | "admin";
    reason?: string;
    overrideRefundPercent?: number;
  }
) {
  const { bookingId, actorId, actorRole, reason = "Cancelled by user", overrideRefundPercent } = params;
  const bookingRef = db.collection(COLLECTIONS.BOOKINGS).doc(bookingId);
  const payRef = db.collection(COLLECTIONS.PAYMENTS).doc(`pay_${bookingId}`);

  return await db.runTransaction(async (tx) => {
    const [bSnap, paySnap] = await Promise.all([tx.get(bookingRef), tx.get(payRef)]);
    if (!bSnap.exists) {
      throw new DomainTransactionError("Booking not found.", 404);
    }
    const booking = bSnap.data() as Booking;

    if (actorRole !== "admin" && booking.student_id !== actorId && booking.teacher_id !== actorId) {
      throw new DomainTransactionError("Forbidden: not authorized for this booking.", 403);
    }
    if (["cancelled", "rejected", "completed"].includes(booking.status)) {
      throw new DomainTransactionError(`Cannot cancel booking in '${booking.status}' status.`, 400);
    }

    const dayKeys = getUtcDateKeysInRange(booking.start_at, booking.end_at);
    const lockSnaps = await Promise.all(
      dayKeys.map((day) =>
        tx.get(db.collection(COLLECTIONS.BOOKING_LOCKS).doc(`${booking.teacher_id}_${day}`))
      )
    );
    const classRef = db.collection(COLLECTIONS.CLASSES).doc(`cls_${bookingId}`);
    const classSnap = await tx.get(classRef);
    const conversationRefs = [
      db.collection(COLLECTIONS.CONVERSATIONS).doc(buildConversationId(booking.student_id, booking.teacher_id, bookingId)),
      db.collection(COLLECTIONS.CONVERSATIONS).doc(buildConversationId(booking.student_id, booking.teacher_id)),
    ];
    const conversationSnaps = await Promise.all(conversationRefs.map((ref) => tx.get(ref)));

    const payData = paySnap.exists ? (paySnap.data() as Payment) : null;
    const paidAmount = payData && payData.status === "paid" ? Number(payData.amount) : 0;
    const refundRef = db.collection(COLLECTIONS.REFUNDS).doc(`ref_${bookingId}`);
    const existingRefundSnap = payData && payData.status === "paid" && paidAmount > 0
      ? await tx.get(refundRef)
      : null;

    let refundPct = 100;
    let policyApplied = "educator_cancelled_full_refund";
    let refundAmount = paidAmount;

    if (typeof overrideRefundPercent === "number" && actorRole === "admin") {
      refundPct = Math.min(100, Math.max(0, overrideRefundPercent));
      policyApplied = `admin_override_${refundPct}pct`;
      refundAmount = Number(((paidAmount * refundPct) / 100).toFixed(2));
    } else {
      const policy = calculateCancellationPolicy(booking.start_at, paidAmount, actorRole);
      refundPct = policy.refundPercent;
      policyApplied = policy.policyKey;
      refundAmount = policy.refundAmount;
    }
    const now = new Date().toISOString();

    tx.update(bookingRef, {
      status: "cancelled",
      cancellation_reason: reason.trim(),
      cancellation_policy_applied: policyApplied,
      refund_amount: refundAmount,
      cancelled_at: now,
      updated_at: now,
    });

    updateSlotInLockDocsTx(tx, db, booking.teacher_id, dayKeys, lockSnaps, bookingId, null);

    // Update associated class doc if present
    if (classSnap.exists) {
      tx.update(classRef, { status: "cancelled", updated_at: now });
    }
    conversationSnaps.forEach((snap) => {
      if (snap.exists) tx.update(snap.ref, { chat_locked: true, chat_lock_reason: "This class was cancelled.", updated_at: now });
    });

    if (payData && payData.status === "paid" && refundAmount > 0) {
      if (!existingRefundSnap?.exists) {
        tx.set(refundRef, {
          id: refundRef.id,
          payment_id: payData.id,
          booking_id: bookingId,
          requested_by: actorId,
          teacher_id: booking.teacher_id,
          amount: refundAmount,
          currency: payData.currency,
          reason: `${policyApplied}: ${reason.trim()}`,
          status: "pending",
          processed_by: null,
          processed_at: null,
          created_at: now,
        });
      }
    }

    const evRef = db.collection(COLLECTIONS.BOOKING_EVENTS).doc();
    tx.set(evRef, {
      id: evRef.id,
      booking_id: bookingId,
      student_id: booking.student_id,
      teacher_id: booking.teacher_id,
      actor_id: actorId,
      actor_role: actorRole,
      event_type: "cancelled",
      from_status: booking.status,
      to_status: "cancelled",
      note: `${policyApplied} (${refundPct}%): ${reason.trim()}`,
      created_at: now,
    });

    const otherUser = actorId === booking.student_id ? booking.teacher_id : booking.student_id;
    const notifyTargets = actorRole === "admin" ? [booking.student_id, booking.teacher_id] : [otherUser];
    for (const targetUid of notifyTargets) {
      await createNotificationTx(tx, db, {
        user_id: targetUid,
        title: `Session Cancelled (${booking.booking_ref || bookingId.slice(0, 8)})`,
        body: `Booking cancelled (${policyApplied}). Reason: ${reason.trim()}`,
        type: "cancellation",
        action_url: targetUid === booking.teacher_id ? "/teacher/requests" : "/student/bookings",
      });
    }

    await appendAuditLogTx(tx, db, {
      actor_id: actorId,
      actor_role: actorRole,
      action: "booking.cancelled",
      entity_type: "booking",
      entity_id: bookingId,
      new_data: { policy: policyApplied, refund_amount: refundAmount, reason: reason.trim() },
    });

    return {
      ...booking,
      status: "cancelled" as const,
      cancellation_policy_applied: policyApplied,
      refund_amount: refundAmount,
    };
  });
}

export async function rescheduleBookingAtomic(
  db: Firestore,
  params: {
    bookingId: string;
    actorId: string;
    actorRole: string;
    newStartAt: string;
    newEndAt: string;
    note?: string;
  }
) {
  const { bookingId, actorId, actorRole, newStartAt, newEndAt, note = "" } = params;
  const startMs = new Date(newStartAt).getTime();
  const endMs = new Date(newEndAt).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs || startMs < Date.now() - 60_000) {
    throw new DomainTransactionError("Valid future startAt and endAt timestamps are required.", 400);
  }

  const bookingRef = db.collection(COLLECTIONS.BOOKINGS).doc(bookingId);
  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(bookingRef);
    if (!snap.exists) {
      throw new DomainTransactionError("Booking not found.", 404);
    }
    const booking = snap.data() as Booking;
    if (actorRole !== "admin" && booking.student_id !== actorId && booking.teacher_id !== actorId) {
      throw new DomainTransactionError("Forbidden: booking access denied.", 403);
    }
    if (!["pending", "confirmed", "rescheduled"].includes(booking.status)) {
      throw new DomainTransactionError("Only pending or confirmed bookings can be rescheduled.", 400);
    }

    const oldDayKeys = getUtcDateKeysInRange(booking.start_at, booking.end_at);
    const newDayKeys = getUtcDateKeysInRange(newStartAt, newEndAt);
    const allDayKeys = Array.from(new Set([...oldDayKeys, ...newDayKeys]));
    const lockSnaps = await Promise.all(
      allDayKeys.map((day) =>
        tx.get(db.collection(COLLECTIONS.BOOKING_LOCKS).doc(`${booking.teacher_id}_${day}`))
      )
    );
    const classRef = db.collection(COLLECTIONS.CLASSES).doc(`cls_${bookingId}`);
    const classSnap = await tx.get(classRef);

    // Ensure no OTHER booking overlaps the new range
    for (const lockSnap of lockSnaps) {
      const slots = (lockSnap.data()?.active_slots as LockSlotEntry[] | undefined) ?? [];
      const conflict = slots.find(
        (s) =>
          s.booking_id !== bookingId &&
          ACTIVE_LOCK_STATUSES.has(s.status) &&
          intervalsOverlap(newStartAt, newEndAt, s.start_at, s.end_at)
      );
      if (conflict) {
        throw new DomainTransactionError("The requested new slot overlaps an existing booking.", 409);
      }
    }

    const now = new Date().toISOString();
    const durationMinutes = Math.round((endMs - startMs) / 60_000);
    const nextStartIso = new Date(startMs).toISOString();
    const nextEndIso = new Date(endMs).toISOString();
    const nextStatus: BookingStatus = "rescheduled";
    const nextRoomCode = `mentora-${bookingId.slice(0, 12)}-${crypto.createHash("sha1").update(nextStartIso).digest("hex").slice(0, 6)}`;

    tx.update(bookingRef, {
      start_at: nextStartIso,
      end_at: nextEndIso,
      duration_minutes: durationMinutes,
      status: nextStatus,
      meeting_room_id: nextRoomCode,
      group_session_id: null,
      group_capacity: null,
      updated_at: now,
    });

    // Update all touched day locks cleanly
    allDayKeys.forEach((day, idx) => {
      const lockRef = db.collection(COLLECTIONS.BOOKING_LOCKS).doc(`${booking.teacher_id}_${day}`);
      const cleaned = ((lockSnaps[idx].data()?.active_slots as LockSlotEntry[] | undefined) ?? []).filter(
        (s) => s.booking_id !== bookingId
      );
      const belongsInNew = newDayKeys.includes(day);
      const updated = belongsInNew
        ? [
            ...cleaned,
            {
              booking_id: bookingId,
              student_id: booking.student_id,
              start_at: nextStartIso,
              end_at: nextEndIso,
              status: nextStatus,
              subject_id: booking.subject_id,
              group_session_id: null,
              group_capacity: null,
            },
          ]
        : cleaned;
      tx.set(
        lockRef,
        {
          teacher_id: booking.teacher_id,
          date_utc: day,
          active_slots: updated,
          updated_at: now,
        },
        { merge: true }
      );
    });

    if (classSnap.exists) {
      tx.update(classRef, {
        scheduled_start: nextStartIso,
        scheduled_end: nextEndIso,
        group_session_id: null,
        room_code: nextRoomCode,
        meeting_url: `https://${process.env.NEXT_PUBLIC_JITSI_DOMAIN || "meet.jit.si"}/${nextRoomCode}`,
        updated_at: now,
      });
    }

    const evRef = db.collection(COLLECTIONS.BOOKING_EVENTS).doc();
    tx.set(evRef, {
      id: evRef.id,
      booking_id: bookingId,
      student_id: booking.student_id,
      teacher_id: booking.teacher_id,
      actor_id: actorId,
      actor_role: actorRole,
      event_type: "rescheduled",
      from_status: booking.status,
      to_status: nextStatus,
      note: note.trim() || `Moved to ${nextStartIso}`,
      created_at: now,
    });

    const otherUser = actorId === booking.student_id ? booking.teacher_id : booking.student_id;
    await createNotificationTx(tx, db, {
      user_id: otherUser,
      title: `Reschedule Requested (${booking.booking_ref || bookingId.slice(0, 8)})`,
      body: `Session proposed for ${nextStartIso.slice(0, 16)} UTC. ${note.trim()}`.trim(),
      type: "booking",
      action_url: otherUser === booking.teacher_id ? "/teacher/requests" : "/student/bookings",
    });

    await appendAuditLogTx(tx, db, {
      actor_id: actorId,
      actor_role: actorRole,
      action: "booking.rescheduled",
      entity_type: "booking",
      entity_id: bookingId,
      new_data: { start_at: nextStartIso, end_at: nextEndIso },
    });

    return { ...booking, start_at: nextStartIso, end_at: nextEndIso, status: nextStatus };
  });
}

export async function markBookingNoShowAtomic(
  db: Firestore,
  params: { bookingId: string; teacherId: string; note?: string }
) {
  const { bookingId, teacherId, note = "Marked as no-show by teacher." } = params;
  const bookingRef = db.collection(COLLECTIONS.BOOKINGS).doc(bookingId);

  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(bookingRef);
    if (!snap.exists) throw new DomainTransactionError("Booking not found.", 404);
    const booking = snap.data() as Booking;
    if (booking.teacher_id !== teacherId) {
      throw new DomainTransactionError("Forbidden: teacher access only.", 403);
    }
    if (booking.status !== "confirmed") {
      throw new DomainTransactionError("Only confirmed bookings can be marked no-show.", 400);
    }

    const dayKeys = getUtcDateKeysInRange(booking.start_at, booking.end_at);
    const lockSnaps = await Promise.all(
      dayKeys.map((day) => tx.get(db.collection(COLLECTIONS.BOOKING_LOCKS).doc(`${teacherId}_${day}`)))
    );

    const now = new Date().toISOString();
    tx.update(bookingRef, { status: "no_show", teacher_notes: note.trim(), updated_at: now });
    updateSlotInLockDocsTx(tx, db, teacherId, dayKeys, lockSnaps, bookingId, null);

    const evRef = db.collection(COLLECTIONS.BOOKING_EVENTS).doc();
    tx.set(evRef, {
      id: evRef.id,
      booking_id: bookingId,
      student_id: booking.student_id,
      teacher_id: booking.teacher_id,
      actor_id: teacherId,
      actor_role: "teacher",
      event_type: "no_show",
      from_status: booking.status,
      to_status: "no_show",
      note: note.trim(),
      created_at: now,
    });

    await appendAuditLogTx(tx, db, {
      actor_id: teacherId,
      actor_role: "teacher",
      action: "booking.no_show",
      entity_type: "booking",
      entity_id: bookingId,
      new_data: { note },
    });

    return { ...booking, status: "no_show" as const };
  });
}

export async function completeBookingPaymentAtomic(
  db: Firestore,
  params: {
    bookingId: string;
    provider: "razorpay" | "stripe" | "sandbox";
    providerPaymentId: string;
    paymentMethod: string;
    idempotencyKey: string;
    providerOrderId?: string | null;
    verifiedVia: string;
  }
) {
  const { bookingId, provider, providerPaymentId, paymentMethod, idempotencyKey, providerOrderId, verifiedVia } = params;
  const bookingRef = db.collection(COLLECTIONS.BOOKINGS).doc(bookingId);
  const payRef = db.collection(COLLECTIONS.PAYMENTS).doc(`pay_${bookingId}`);

  return await db.runTransaction(async (tx) => {
    const [bSnap, pSnap] = await Promise.all([tx.get(bookingRef), tx.get(payRef)]);
    if (!bSnap.exists) throw new DomainTransactionError("Booking not found.", 404);
    const booking = bSnap.data() as Booking;

    const existingPay = pSnap.exists ? (pSnap.data() as Payment) : null;
    if (existingPay?.status === "paid") {
      return existingPay;
    }

    const now = new Date().toISOString();
    const receiptNumber =
      existingPay?.receipt_number || `RCPT-${bookingId.slice(0, 8).toUpperCase()}-${Date.now().toString().slice(-4)}`;

    const settled: Payment & { updated_at: string } = {
      id: payRef.id,
      booking_id: bookingId,
      student_id: booking.student_id,
      teacher_id: booking.teacher_id,
      amount: existingPay?.amount ?? booking.total_amount,
      platform_fee: existingPay?.platform_fee ?? booking.platform_fee,
      teacher_payout: existingPay?.teacher_payout ?? booking.teacher_net_amount,
      currency: existingPay?.currency ?? booking.currency,
      provider,
      payment_method: paymentMethod,
      provider_order_id: providerOrderId ?? existingPay?.provider_order_id ?? null,
      provider_payment_id: providerPaymentId,
      idempotency_key: idempotencyKey,
      receipt_number: receiptNumber,
      verified_via: verifiedVia,
      failure_reason: null,
      status: "paid",
      paid_at: now,
      created_at: existingPay?.created_at ?? now,
      updated_at: now,
    };

    tx.set(payRef, settled, { merge: true });

    const logRef = db.collection(COLLECTIONS.TRANSACTION_LOGS).doc();
    tx.set(logRef, {
      id: logRef.id,
      payment_id: payRef.id,
      booking_id: bookingId,
      subscription_id: null,
      user_id: booking.student_id,
      event_type: `payment.settled.${provider}`,
      provider,
      payment_method: paymentMethod,
      amount: settled.amount,
      currency: settled.currency,
      status: "paid",
      idempotency_key: idempotencyKey,
      provider_reference: providerPaymentId,
      created_at: now,
    });

    await createNotificationTx(tx, db, {
      user_id: booking.student_id,
      title: `Payment Confirmed (${receiptNumber})`,
      body: `Payment of ${settled.currency} ${settled.amount} succeeded for booking ${booking.booking_ref || bookingId.slice(0, 8)}.`,
      type: "payment",
      action_url: "/student/payments",
    });
    await createNotificationTx(tx, db, {
      user_id: booking.teacher_id,
      title: `Session Payment Received`,
      body: `Booking ${booking.booking_ref || bookingId.slice(0, 8)} is paid (${settled.currency} ${settled.teacher_payout} net).`,
      type: "payment",
      action_url: "/teacher/earnings",
    });

    await appendAuditLogTx(tx, db, {
      actor_id: booking.student_id,
      actor_role: "student",
      action: "payment.paid",
      entity_type: "payment",
      entity_id: payRef.id,
      new_data: { provider, receipt_number: receiptNumber, amount: settled.amount },
    });

    return settled;
  });
}

export async function failBookingPaymentAtomic(
  db: Firestore,
  params: { bookingId: string; reason: string; provider: string; paymentMethod: string }
) {
  const { bookingId, reason, provider, paymentMethod } = params;
  const bookingRef = db.collection(COLLECTIONS.BOOKINGS).doc(bookingId);
  const payRef = db.collection(COLLECTIONS.PAYMENTS).doc(`pay_${bookingId}`);

  return await db.runTransaction(async (tx) => {
    const [bSnap, pSnap] = await Promise.all([tx.get(bookingRef), tx.get(payRef)]);
    if (!bSnap.exists) return null;
    const booking = bSnap.data() as Booking;
    const existing = pSnap.exists ? (pSnap.data() as Payment) : null;
    if (existing?.status === "paid") return existing;

    const now = new Date().toISOString();
    const updated = {
      id: payRef.id,
      booking_id: bookingId,
      student_id: booking.student_id,
      teacher_id: booking.teacher_id,
      amount: existing?.amount ?? booking.total_amount,
      platform_fee: existing?.platform_fee ?? booking.platform_fee,
      teacher_payout: existing?.teacher_payout ?? booking.teacher_net_amount,
      currency: existing?.currency ?? booking.currency,
      provider,
      payment_method: paymentMethod,
      failure_reason: reason,
      status: "failed" as const,
      created_at: existing?.created_at ?? now,
      updated_at: now,
    };
    tx.set(payRef, updated, { merge: true });

    const logRef = db.collection(COLLECTIONS.TRANSACTION_LOGS).doc();
    tx.set(logRef, {
      id: logRef.id,
      payment_id: payRef.id,
      booking_id: bookingId,
      subscription_id: null,
      user_id: booking.student_id,
      event_type: `payment.failed.${provider}`,
      provider,
      payment_method: paymentMethod,
      amount: updated.amount,
      currency: updated.currency,
      status: "failed",
      idempotency_key: null,
      provider_reference: null,
      created_at: now,
    });

    await createNotificationTx(tx, db, {
      user_id: booking.student_id,
      title: "Payment Unsuccessful",
      body: reason,
      type: "payment",
      action_url: "/student/payments",
    });

    return updated;
  });
}

export async function processRefundAtomic(
  db: Firestore,
  params: { refundId: string; adminId: string; status: "approved" | "processed" | "rejected"; note?: string }
) {
  const { refundId, adminId, status, note = "" } = params;
  const refDoc = db.collection(COLLECTIONS.REFUNDS).doc(refundId);

  return await db.runTransaction(async (tx) => {
    const rSnap = await tx.get(refDoc);
    if (!rSnap.exists) throw new DomainTransactionError("Refund record not found.", 404);
    const refund = rSnap.data() as {
      id: string;
      payment_id: string;
      booking_id: string;
      requested_by: string;
      amount: number;
      currency?: string;
      status: string;
    };

    const payRef = db.collection(COLLECTIONS.PAYMENTS).doc(refund.payment_id);
    const pSnap = await tx.get(payRef);
    const now = new Date().toISOString();

    tx.update(refDoc, {
      status,
      processed_by: adminId,
      processed_at: now,
      resolution_notes: note.trim(),
    });

    if ((status === "approved" || status === "processed") && pSnap.exists) {
      const payData = pSnap.data() as Payment;
      const newPayStatus = refund.amount >= payData.amount ? "refunded" : "partially_refunded";
      tx.update(payRef, { status: newPayStatus, updated_at: now });

      const logRef = db.collection(COLLECTIONS.TRANSACTION_LOGS).doc();
      tx.set(logRef, {
        id: logRef.id,
        payment_id: payData.id,
        booking_id: refund.booking_id,
        subscription_id: null,
        user_id: refund.requested_by,
        event_type: `refund.${status}`,
        provider: payData.provider,
        payment_method: payData.payment_method || "refund",
        amount: refund.amount,
        currency: payData.currency,
        status: newPayStatus,
        idempotency_key: `ref_${refundId}`,
        provider_reference: refundId,
        created_at: now,
      });
    }

    await createNotificationTx(tx, db, {
      user_id: refund.requested_by,
      title: `Refund ${status.toUpperCase()}`,
      body: `Your refund request of ${refund.currency || "INR"} ${refund.amount} has been ${status}.`,
      type: "payment",
      action_url: "/student/payments",
    });

    await appendAuditLogTx(tx, db, {
      actor_id: adminId,
      actor_role: "admin",
      action: `refund.${status}`,
      entity_type: "refund",
      entity_id: refundId,
      new_data: { amount: refund.amount, status },
    });

    return { ...refund, status };
  });
}

export async function createTeacherPayoutAtomic(
  db: Firestore,
  params: {
    teacherId: string;
    adminId: string;
    referenceCode?: string;
    currency?: string;
    amount?: number;
    periodStart?: string;
    periodEnd?: string;
  }
) {
  const { teacherId, adminId, referenceCode, currency = "INR", amount, periodStart, periodEnd } = params;
  const [paidSnaps, existingPayoutSnaps] = await Promise.all([
    db
      .collection(COLLECTIONS.PAYMENTS)
      .where("teacher_id", "==", teacherId)
      .where("status", "==", "paid")
      .get(),
    db.collection(COLLECTIONS.PAYOUTS).where("teacher_id", "==", teacherId).get(),
  ]);

  const totalEarned = paidSnaps.docs.reduce((acc, d) => acc + Number(d.data().teacher_payout || 0), 0);
  const alreadyPaidOut = existingPayoutSnaps.docs
    .filter((d) => ["paid", "processing"].includes(String(d.data().status)))
    .reduce((acc, d) => acc + Number(d.data().amount || 0), 0);

  const availableBalance = Number((totalEarned - alreadyPaidOut).toFixed(2));
  if (availableBalance <= 0) {
    throw new DomainTransactionError("No available earnings balance remaining for this teacher.", 400);
  }
  const payoutAmount = amount !== undefined ? Number(Number(amount).toFixed(2)) : availableBalance;
  if (!Number.isFinite(payoutAmount) || payoutAmount <= 0) {
    throw new DomainTransactionError("Payout amount must be positive.", 400);
  }
  if (payoutAmount > availableBalance) {
    throw new DomainTransactionError(
      `Requested payout (₹${payoutAmount.toFixed(2)}) exceeds available balance (₹${availableBalance.toFixed(2)}).`,
      400
    );
  }

  return await db.runTransaction(async (tx) => {
    const payoutRef = db.collection(COLLECTIONS.PAYOUTS).doc();
    const now = new Date().toISOString();
    const refCode = referenceCode?.trim() || `PO-${Date.now().toString().slice(-6)}`;
    const payoutDoc = {
      id: payoutRef.id,
      teacher_id: teacherId,
      amount: payoutAmount,
      currency,
      status: "paid",
      period_start: periodStart?.trim() || new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10),
      period_end: periodEnd?.trim() || now.slice(0, 10),
      reference_code: refCode,
      paid_at: now,
      created_at: now,
    };
    tx.set(payoutRef, payoutDoc);

    const logRef = db.collection(COLLECTIONS.TRANSACTION_LOGS).doc();
    tx.set(logRef, {
      id: logRef.id,
      payment_id: null,
      booking_id: null,
      subscription_id: null,
      user_id: teacherId,
      event_type: "payout.disbursed",
      provider: "bank_transfer",
      payment_method: "payout",
      amount: payoutAmount,
      currency,
      status: "paid",
      idempotency_key: `payout_${payoutRef.id}`,
      provider_reference: refCode,
      created_at: now,
    });

    await createNotificationTx(tx, db, {
      user_id: teacherId,
      title: `Payout Disbursed (${refCode})`,
      body: `${currency} ${payoutAmount} has been settled to your payout account.`,
      type: "payment",
      action_url: "/teacher/earnings",
    });

    await appendAuditLogTx(tx, db, {
      actor_id: adminId,
      actor_role: "admin",
      action: "payout.paid",
      entity_type: "payout",
      entity_id: payoutRef.id,
      new_data: { teacher_id: teacherId, amount: payoutAmount, reference_code: refCode },
    });

    return payoutDoc;
  });
}

export async function subscribeUserPlanAtomic(
  db: Firestore,
  params: {
    userId: string;
    planSlug: "free" | "plus" | "premium";
    provider: "free" | "razorpay" | "stripe" | "sandbox";
    providerSubscriptionId?: string | null;
    currency?: string;
  }
) {
  const { userId, planSlug, provider, providerSubscriptionId = null, currency = "INR" } = params;
  const planSnap = await db
    .collection(COLLECTIONS.SUBSCRIPTION_PLANS)
    .where("slug", "==", planSlug)
    .limit(1)
    .get();

  let plan: SubscriptionPlan | null = planSnap.empty
    ? null
    : ({ id: planSnap.docs[0].id, ...planSnap.docs[0].data() } as SubscriptionPlan);

  if (!plan) {
    // Built-in safe plan defaults if seed not yet uploaded
    const fallbackMap: Record<"free" | "plus" | "premium", SubscriptionPlan> = {
      free: {
        id: "plan_free",
        slug: "free",
        name: "Free",
        description: "Basic access to Mentora teacher discovery & 1-on-1 booking.",
        monthly_price_usd: 0,
        monthly_price_inr: 0,
        discount_percent: 0,
        priority_booking: false,
        benefits: ["Teacher discovery", "Session chat & live classes"],
        is_active: true,
      },
      plus: {
        id: "plan_plus",
        slug: "plus",
        name: "Mentora Plus",
        description: "10% session discount, priority booking slots & Mentora AI Study Plans.",
        monthly_price_usd: 19,
        monthly_price_inr: 1499,
        discount_percent: 10,
        priority_booking: true,
        benefits: ["10% off all sessions", "Priority booking", "Unlimited AI study plans"],
        is_active: true,
      },
      premium: {
        id: "plan_premium",
        slug: "premium",
        name: "Mentora Premium",
        description: "20% session discount, priority teacher support & unlimited AI revision tools.",
        monthly_price_usd: 39,
        monthly_price_inr: 2999,
        discount_percent: 20,
        priority_booking: true,
        benefits: ["20% off all sessions", "VIP support", "Full AI mentor & post-class synthesis"],
        is_active: true,
      },
    };
    plan = fallbackMap[planSlug];
  }

  return await db.runTransaction(async (tx) => {
    const subRef = db.collection(COLLECTIONS.SUBSCRIPTIONS).doc(`sub_${userId}`);
    const now = new Date().toISOString();
    const periodEnd = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const amountPaid = currency === "INR" ? plan!.monthly_price_inr : plan!.monthly_price_usd;

    const subDoc = {
      id: subRef.id,
      user_id: userId,
      plan_id: plan!.id,
      plan_slug: plan!.slug,
      status: "active" as const,
      provider: planSlug === "free" ? ("free" as const) : provider,
      provider_subscription_id: providerSubscriptionId,
      currency,
      amount_paid: amountPaid,
      current_period_start: now,
      current_period_end: periodEnd,
      updated_at: now,
    };

    tx.set(subRef, subDoc, { merge: true });

    const logRef = db.collection(COLLECTIONS.TRANSACTION_LOGS).doc();
    tx.set(logRef, {
      id: logRef.id,
      payment_id: null,
      booking_id: null,
      subscription_id: subRef.id,
      user_id: userId,
      event_type: `subscription.activated.${planSlug}`,
      provider: subDoc.provider,
      payment_method: "subscription",
      amount: amountPaid,
      currency,
      status: "active",
      idempotency_key: `sub_${userId}_${planSlug}_${now.slice(0, 10)}`,
      provider_reference: providerSubscriptionId,
      created_at: now,
    });

    await createNotificationTx(tx, db, {
      user_id: userId,
      title: `Plan Updated: ${plan!.name}`,
      body: `Your ${plan!.name} membership is now active.`,
      type: "system",
      action_url: "/student/payments",
    });

    return { subscription: subDoc, plan };
  });
}

export async function completeClassAtomic(
  db: Firestore,
  params: {
    classId: string;
    teacherId: string;
    sessionSummary?: string;
    attendanceStatus?: "present" | "late" | "absent" | "excused";
    attendanceNotes?: string;
  }
) {
  const {
    classId,
    teacherId,
    sessionSummary = "",
    attendanceStatus = "present",
    attendanceNotes = "",
  } = params;
  const classRef = db.collection(COLLECTIONS.CLASSES).doc(classId);

  return await db.runTransaction(async (tx) => {
    const rootSnap = await tx.get(classRef);
    if (!rootSnap.exists) throw new DomainTransactionError("Class not found.", 404);
    const root = rootSnap.data()!;
    if (root.teacher_id !== teacherId) {
      throw new DomainTransactionError("Only the assigned teacher can end this class.", 403);
    }

    const groupQuery = root.group_session_id
      ? db.collection(COLLECTIONS.CLASSES).where("group_session_id", "==", root.group_session_id)
      : db.collection(COLLECTIONS.CLASSES).where("booking_id", "==", root.booking_id);
    const groupSnap = await tx.get(groupQuery);
    const classDocs = groupSnap.docs.filter((doc) => doc.data().teacher_id === teacherId);
    if (classDocs.length === 0) throw new DomainTransactionError("Class group not found.", 404);

    const members = classDocs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        ref: doc.ref,
        data,
        bookingRef: db.collection(COLLECTIONS.BOOKINGS).doc(data.booking_id),
        studentRef: db.collection(COLLECTIONS.STUDENT_PROFILES).doc(data.student_id),
        attendanceRef: db.collection(COLLECTIONS.ATTENDANCE).doc(`att_${doc.id}_${data.student_id}`),
        conversationRefs: [
          db.collection(COLLECTIONS.CONVERSATIONS).doc(buildConversationId(data.student_id, teacherId, data.booking_id)),
          db.collection(COLLECTIONS.CONVERSATIONS).doc(buildConversationId(data.student_id, teacherId)),
        ],
      };
    });
    const conversationRefs = members.flatMap((member) => member.conversationRefs);
    const reads = await Promise.all([
      ...members.map((member) => tx.get(member.bookingRef)),
      ...members.map((member) => tx.get(member.studentRef)),
      tx.get(db.collection(COLLECTIONS.TEACHER_PROFILES).doc(teacherId)),
      ...conversationRefs.map((ref) => tx.get(ref)),
    ]);
    const bookingSnaps = reads.slice(0, members.length);
    const studentSnaps = reads.slice(members.length, members.length * 2);
    const teacherSnap = reads[members.length * 2];
    const conversationSnaps = reads.slice(members.length * 2 + 1);
    const now = new Date().toISOString();
    const finalSummary = sessionSummary.trim() || "Session completed.";
    const presenceByStudent = new Map<string, { total_seconds: number; joined_at?: string | null }>();
    for (const doc of classDocs) {
      const presence = doc.data().participant_sessions || {};
      for (const [participantId, participantSession] of Object.entries(presence) as Array<[
        string,
        { total_seconds?: number; joined_at?: string | null; role?: string }
      ]>) {
        const previous = presenceByStudent.get(participantId);
        const liveSeconds = participantSession.joined_at
          ? Math.max(0, Math.floor((Date.now() - Date.parse(participantSession.joined_at)) / 1000))
          : 0;
        const totalSeconds = Number(participantSession.total_seconds || 0) + liveSeconds;
        if (!previous || totalSeconds > previous.total_seconds) {
          presenceByStudent.set(participantId, {
            total_seconds: totalSeconds,
            joined_at: participantSession.joined_at,
          });
        }
      }
    }
    let attendedCount = 0;
    let teacherSessionShouldIncrement = false;

    // Complete the shared room while keeping booking, attendance, and learning metrics per student.
    members.forEach((member, index) => {
      const bookingSnap = bookingSnaps[index];
      const studentSnap = studentSnaps[index];
      const isGroup = Boolean(root.group_session_id);
      const studentPresence = presenceByStudent.get(member.data.student_id);
      const actualAttendedMinutes = Math.floor((studentPresence?.total_seconds || 0) / 60);
      const attended = isGroup
        ? Number(studentPresence?.total_seconds || 0) > 0 || Boolean(studentPresence?.joined_at)
        : attendanceStatus !== "absent";
      const memberAttendance = isGroup
        ? attended ? (attendanceStatus === "late" ? "late" : "present") : "absent"
        : attendanceStatus;
      const scheduledDurationMin = Math.max(
        0,
        Math.floor((Date.parse(member.data.scheduled_end) - Date.parse(member.data.scheduled_start)) / 60_000)
      );
      const actualStartMs = Date.parse(member.data.actual_start || "");
      const measuredMinutes = isGroup
        ? actualAttendedMinutes + (studentPresence?.joined_at
            ? Math.floor((Date.parse(now) - Date.parse(studentPresence.joined_at)) / 60_000)
            : 0)
        : Number.isFinite(actualStartMs)
          ? Math.floor((Date.parse(now) - actualStartMs) / 60_000)
          : 0;
      const durationMin = ["present", "late"].includes(memberAttendance)
        ? Math.max(0, Math.min(scheduledDurationMin, measuredMinutes))
        : 0;

      tx.update(member.ref, {
        status: "ended",
        actual_end: now,
        session_summary: finalSummary,
        updated_at: now,
      });
      for (const conversationRef of member.conversationRefs) {
        const conversationSnap = conversationSnaps.find((snap) => snap.ref.path === conversationRef.path);
        if (conversationSnap?.exists) {
          tx.update(conversationRef, {
            chat_locked: true,
            chat_lock_reason: "This class is complete. Book another class with this teacher to open a new chat.",
            updated_at: now,
          });
        }
      }
      tx.set(member.attendanceRef, {
        id: member.attendanceRef.id,
        class_id: member.id,
        student_id: member.data.student_id,
        teacher_id: teacherId,
        status: memberAttendance,
        joined_at: member.data.actual_start || now,
        left_at: now,
        duration_minutes: durationMin,
        notes: attendanceNotes.trim(),
        created_at: now,
      }, { merge: true });

      if (bookingSnap.exists && bookingSnap.data()?.status !== "completed") {
        tx.update(member.bookingRef, {
          status: "completed",
          teacher_notes: finalSummary,
          updated_at: now,
        });
        if (studentSnap.exists && durationMin > 0) {
          const studentData = studentSnap.data()!;
          tx.update(member.studentRef, {
            total_sessions_completed: Number(studentData.total_sessions_completed || 0) + 1,
            total_learning_minutes: Number(studentData.total_learning_minutes || 0) + durationMin,
            updated_at: now,
          });
        }
        if (durationMin > 0) teacherSessionShouldIncrement = true;
      }
      if (attended) attendedCount += 1;
      if (!bookingSnap.exists || bookingSnap.data()?.status !== "completed") {
        void createNotificationTx(tx, db, {
          user_id: member.data.student_id,
          title: "Class Completed & Notes Added",
          body: "Your teacher completed the session. You can now review notes or leave a rating.",
          type: "booking",
          action_url: "/student/classes",
        });
      }
    });

    if (teacherSnap.exists && teacherSessionShouldIncrement) {
      tx.update(db.collection(COLLECTIONS.TEACHER_PROFILES).doc(teacherId), {
        total_sessions: Number(teacherSnap.data()?.total_sessions || 0) + 1,
        updated_at: now,
      });
    }

    await appendAuditLogTx(tx, db, {
      actor_id: teacherId,
      actor_role: "teacher",
      action: "class.completed",
      entity_type: "class",
      entity_id: classId,
      new_data: { group_session_id: root.group_session_id || null, student_count: members.length, attended_count: attendedCount },
    });

    return { ok: true, classId, groupSize: members.length, attendedCount, status: "ended" };
  });
}

export async function adminDecideTeacherVerificationAtomic(
  db: Firestore,
  adminAuth: Auth,
  params: {
    teacherId: string;
    adminId: string;
    decision: "approved" | "rejected" | "documents_requested";
    reason: string;
    requestedDocuments?: string[];
  }
) {
  const { teacherId, adminId, decision, reason, requestedDocuments = [] } = params;
  const tpRef = db.collection(COLLECTIONS.TEACHER_PROFILES).doc(teacherId);
  const profileRef = db.collection(COLLECTIONS.PROFILES).doc(teacherId);

  const result = await db.runTransaction(async (tx) => {
    const [tpSnap, pSnap] = await Promise.all([tx.get(tpRef), tx.get(profileRef)]);
    if (!tpSnap.exists || !pSnap.exists) {
      throw new DomainTransactionError("Teacher profile not found.", 404);
    }

    const now = new Date().toISOString();
    const verificationStatus: VerificationStatus =
      decision === "approved"
        ? "approved"
        : decision === "rejected"
          ? "rejected"
          : "under_review";
    const accountStatus: AccountStatus =
      decision === "approved" ? "active" : decision === "rejected" ? "rejected" : "pending_verification";

    tx.update(tpRef, {
      verification_status: verificationStatus,
      rejection_reason: decision === "approved" ? null : reason.trim(),
      verification_notes:
        decision === "approved" ? reason.trim() || "Approved by MENTORA administrator" : reason.trim(),
      verified_by: adminId,
      verified_at: decision === "approved" ? now : null,
      updated_at: now,
    });

    tx.update(profileRef, { status: accountStatus, updated_at: now });

    const histRef = db.collection(COLLECTIONS.TEACHER_VERIFICATION_HISTORY).doc();
    tx.set(histRef, {
      id: histRef.id,
      teacher_id: teacherId,
      admin_id: adminId,
      decision,
      notes: reason.trim() || (decision === "approved" ? "Approved by administrator" : "Verification update"),
      requested_documents: requestedDocuments.map((d) => d.trim()).filter(Boolean),
      created_at: now,
    });

    await createNotificationTx(tx, db, {
      user_id: teacherId,
      title:
        decision === "approved"
          ? "Teacher Verification Approved!"
          : decision === "rejected"
            ? "Verification Needs Attention"
            : "Additional Verification Documents Requested",
      body:
        decision === "approved"
          ? "Congratulations! Your Mentora teacher profile is verified and live in discovery."
          : reason.trim(),
      type: "verification",
      action_url: "/teacher/dashboard",
    });

    await appendAuditLogTx(tx, db, {
      actor_id: adminId,
      actor_role: "admin",
      action: `teacher.verification.${decision}`,
      entity_type: "teacher_profile",
      entity_id: teacherId,
      new_data: { verification_status: verificationStatus, account_status: accountStatus, reason },
    });

    return { verificationStatus, accountStatus };
  });

  // Sync Firebase Auth custom claims immediately
  try {
    await adminAuth.setCustomUserClaims(teacherId, {
      role: "teacher",
      status: result.accountStatus,
    });
  } catch {
    // Non-fatal if running against unit mock without auth record
  }

  return result;
}

export async function adminUpdateUserStatusAtomic(
  db: Firestore,
  adminAuth: Auth,
  params: { userId: string; adminId: string; status: AccountStatus; reason?: string }
) {
  const { userId, adminId, status, reason = "" } = params;
  if (userId === adminId && status === "suspended") {
    throw new DomainTransactionError("You cannot suspend your own administrator account.", 400);
  }

  const profileRef = db.collection(COLLECTIONS.PROFILES).doc(userId);
  const updatedProfile = await db.runTransaction(async (tx) => {
    const snap = await tx.get(profileRef);
    if (!snap.exists) throw new DomainTransactionError("User profile not found.", 404);
    const p = snap.data() as Profile;
    const now = new Date().toISOString();

    tx.update(profileRef, { status, updated_at: now });
    await createNotificationTx(tx, db, {
      user_id: userId,
      title: status === "suspended" ? "Account Suspended" : "Account Activated",
      body: reason.trim() || `Your Mentora account status was updated to ${status}.`,
      type: "system",
      action_url:
        p.role === "teacher"
          ? "/teacher/support"
          : p.role === "student"
            ? "/student/support"
            : "/contact",
    });
    await appendAuditLogTx(tx, db, {
      actor_id: adminId,
      actor_role: "admin",
      action: `user.status.${status}`,
      entity_type: "profile",
      entity_id: userId,
      new_data: { status, reason: reason.trim() },
    });
    return { ...p, status };
  });

  try {
    await adminAuth.updateUser(userId, { disabled: status === "suspended" });
    await adminAuth.setCustomUserClaims(userId, {
      role: updatedProfile.role,
      status,
    });
  } catch {
    // Ignore if user missing from Auth in test/seed state
  }

  return updatedProfile;
}

export async function submitReviewAtomic(
  db: Firestore,
  params: { bookingId: string; studentId: string; rating: number; comment: string }
) {
  const { bookingId, studentId, rating, comment } = params;
  if (rating < 1 || rating > 5) {
    throw new DomainTransactionError("Rating must be between 1 and 5.", 400);
  }

  const bookingRef = db.collection(COLLECTIONS.BOOKINGS).doc(bookingId);
  const reviewRef = db.collection(COLLECTIONS.REVIEWS).doc(`rev_${bookingId}_${studentId}`);

  const teacherReviews = await db
    .collection(COLLECTIONS.REVIEWS)
    .where("is_hidden", "==", false)
    .get();

  return await db.runTransaction(async (tx) => {
    const [bSnap, rSnap] = await Promise.all([tx.get(bookingRef), tx.get(reviewRef)]);
    if (!bSnap.exists) throw new DomainTransactionError("Booking not found.", 404);
    const booking = bSnap.data() as Booking;
    if (booking.student_id !== studentId) {
      throw new DomainTransactionError("Forbidden: you can only review your own session.", 403);
    }
    if (booking.status !== "completed") {
      throw new DomainTransactionError("Only completed sessions can be reviewed.", 400);
    }

    const teacherRef = db.collection(COLLECTIONS.TEACHER_PROFILES).doc(booking.teacher_id);
    const tSnap = await tx.get(teacherRef);
    const now = new Date().toISOString();

    const reviewDoc = {
      id: reviewRef.id,
      booking_id: bookingId,
      student_id: studentId,
      teacher_id: booking.teacher_id,
      rating: Math.round(rating),
      comment: comment.trim(),
      is_moderated: false,
      is_hidden: false,
      created_at: rSnap.exists ? rSnap.data()?.created_at || now : now,
      updated_at: now,
    };
    tx.set(reviewRef, reviewDoc, { merge: true });

    // Recompute teacher rating_avg & review_count
    const otherRatings = teacherReviews.docs
      .filter((d) => d.data().teacher_id === booking.teacher_id && d.id !== reviewRef.id)
      .map((d) => Number(d.data().rating || 0));
    const allRatings = [...otherRatings, reviewDoc.rating];
    const avg = Number(
      (allRatings.reduce((a, b) => a + b, 0) / Math.max(1, allRatings.length)).toFixed(2)
    );

    if (tSnap.exists) {
      tx.update(teacherRef, {
        rating_avg: avg,
        review_count: allRatings.length,
        updated_at: now,
      });
    }

    await createNotificationTx(tx, db, {
      user_id: booking.teacher_id,
      title: `New ${reviewDoc.rating}-Star Review`,
      body: comment.trim() || "A student reviewed your completed session.",
      type: "system",
      action_url: "/teacher/reviews",
    });

    return reviewDoc;
  });
}
