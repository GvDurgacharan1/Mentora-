import type { Firestore, Query, WhereFilterOp } from "firebase-admin/firestore";
import { COLLECTIONS } from "./collections";
import type {
  AvailabilitySlot,
  Booking,
  BookingEvent,
  Complaint,
  Conversation,
  OnlineClass,
  Payment,
  Profile,
  Review,
  Subject,
  SubscriptionPlan,
  TeacherProfile,
  TeacherSubject,
  UserSubscription,
} from "@/types/database";
import type { TeacherCatalogItem } from "@/lib/booking/discovery";

function compareQueryValues(left: unknown, right: unknown): number {
  if (typeof left === "number" && typeof right === "number") return left - right;
  if (typeof left === "string" && typeof right === "string") return left.localeCompare(right);
  if (typeof left === "boolean" && typeof right === "boolean") return Number(left) - Number(right);
  return String(left).localeCompare(String(right));
}

export async function getDocById<T extends { id: string }>(
  db: Firestore,
  collectionName: string,
  id: string
): Promise<T | null> {
  if (!id) return null;
  const snap = await db.collection(collectionName).doc(id).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() } as T;
}

export async function getDocsMapByIds<T extends { id: string }>(
  db: Firestore,
  collectionName: string,
  ids: Array<string | null | undefined>
): Promise<Record<string, T>> {
  const uniqueIds = Array.from(new Set(ids.filter((v): v is string => Boolean(v))));
  if (uniqueIds.length === 0) return {};

  const refs = uniqueIds.map((id) => db.collection(collectionName).doc(id));
  const snaps = await db.getAll(...refs);
  const map: Record<string, T> = {};
  for (const snap of snaps) {
    if (snap.exists) {
      map[snap.id] = { id: snap.id, ...snap.data() } as T;
    }
  }
  return map;
}

export interface SimpleFilter {
  field: string;
  op: WhereFilterOp;
  value: unknown;
}

export async function listCollection<T extends { id: string }>(
  db: Firestore,
  collectionName: string,
  opts?: {
    filters?: SimpleFilter[];
    sortField?: keyof T & string;
    sortDir?: "asc" | "desc";
    limit?: number;
    useServerOrder?: boolean;
  }
): Promise<T[]> {
  const filters = opts?.filters ?? [];
  const buildBaseQuery = () => {
    let q: Query = db.collection(collectionName);
    for (const f of filters) {
      q = q.where(f.field, f.op, f.value);
    }
    return q;
  };

  let usedServerOrder = false;
  let query = buildBaseQuery();
  if (opts?.sortField && (filters.length === 0 || opts.useServerOrder)) {
    query = query.orderBy(opts.sortField, opts.sortDir === "desc" ? "desc" : "asc");
    if (opts.limit) {
      query = query.limit(opts.limit);
    }
    usedServerOrder = true;
  } else if (opts?.limit && !opts.sortField) {
    query = query.limit(opts.limit);
  }

  let snap;
  try {
    snap = await query.get();
  } catch (err: unknown) {
    const code = typeof err === "object" && err && "code" in err ? (err as { code?: unknown }).code : undefined;
    const msg = err instanceof Error ? err.message : String(err ?? "");
    const missingIndex =
      code === 9 ||
      code === "failed-precondition" ||
      /requires an index|FAILED_PRECONDITION/i.test(msg);
    if (missingIndex) {
      usedServerOrder = false;
      // Keep a single-field server filter (normally an owner ID), and finish
      // the remaining predicates locally when Firestore has no composite index.
      // This avoids turning a missing index into a page-level runtime failure.
      const fallbackQuery = filters.length > 1
        ? db.collection(collectionName).where(filters[0].field, filters[0].op, filters[0].value)
        : buildBaseQuery();
      snap = await fallbackQuery.get();
    } else {
      throw err;
    }
  }

  let rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);

  if (filters.length > 1) {
    rows = rows.filter((row) => filters.every((filter) => {
      const actual = (row as Record<string, unknown>)[filter.field];
      const expected = filter.value;
      switch (filter.op as string) {
        case "==": return actual === expected;
        case "!=": return actual !== undefined && actual !== expected;
        case "<": return actual != null && expected != null && compareQueryValues(actual, expected) < 0;
        case "<=": return actual != null && expected != null && compareQueryValues(actual, expected) <= 0;
        case ">": return actual != null && expected != null && compareQueryValues(actual, expected) > 0;
        case ">=": return actual != null && expected != null && compareQueryValues(actual, expected) >= 0;
        case "in": return Array.isArray(expected) && expected.includes(actual);
        case "not-in": return Array.isArray(expected) && actual != null && !expected.includes(actual);
        case "array-contains": return Array.isArray(actual) && actual.includes(expected);
        case "array-contains-any": return Array.isArray(actual) && Array.isArray(expected) && actual.some((value) => expected.includes(value));
        default: return true;
      }
    }));
  }

  if (opts?.sortField && !usedServerOrder) {
    const field = opts.sortField;
    const dir = opts.sortDir === "desc" ? -1 : 1;
    rows.sort((a, b) => {
      const av = (a as Record<string, unknown>)[field];
      const bv = (b as Record<string, unknown>)[field];
      if (av === bv) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      return av < bv ? -1 * dir : 1 * dir;
    });
  }

  if (opts?.limit) {
    rows = rows.slice(0, opts.limit);
  }
  return rows;
}

const subjectCacheByDb = new WeakMap<Firestore, { expiresAt: number; subjects: Subject[] }>();

async function getAllSubjectsFast(db: Firestore): Promise<Subject[]> {
  const cached = subjectCacheByDb.get(db);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached.subjects;
  }
  const subjects = await listCollection<Subject>(db, COLLECTIONS.SUBJECTS);
  subjectCacheByDb.set(db, { expiresAt: now + 60_000, subjects });
  return subjects;
}

export async function listByFieldValues<T extends { id: string }>(
  db: Firestore,
  collectionName: string,
  field: string,
  values: Array<string | null | undefined>
): Promise<T[]> {
  const unique = Array.from(new Set(values.filter((v): v is string => Boolean(v))));
  if (unique.length === 0) return [];

  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) {
    chunks.push(unique.slice(i, i + 30));
  }

  const snaps = await Promise.all(
    chunks.map((chunk) =>
      chunk.length === 1
        ? db.collection(collectionName).where(field, "==", chunk[0]).get()
        : db.collection(collectionName).where(field, "in", chunk).get()
    )
  );

  const out: T[] = [];
  for (const snap of snaps) {
    for (const d of snap.docs) {
      out.push({ id: d.id, ...d.data() } as T);
    }
  }
  return out;
}

export async function hydrateTeachers(
  db: Firestore,
  teacherProfiles: TeacherProfile[],
  opts?: {
    includeAllAvailability?: boolean;
    approvedQualificationsOnly?: boolean;
    subjects?: Subject[];
  }
): Promise<TeacherCatalogItem[]> {
  if (teacherProfiles.length === 0) return [];
  const teacherIds = teacherProfiles.map((t) => t.id);

  const [profileMap, allSubjects, allTeacherSubjects, allAvail, allQuals] = await Promise.all([
    getDocsMapByIds<Profile>(db, COLLECTIONS.PROFILES, teacherIds),
    opts?.subjects ? Promise.resolve(opts.subjects) : getAllSubjectsFast(db),
    listByFieldValues<TeacherSubject>(db, COLLECTIONS.TEACHER_SUBJECTS, "teacher_id", teacherIds),
    listByFieldValues<AvailabilitySlot>(db, COLLECTIONS.AVAILABILITY, "teacher_id", teacherIds),
    listByFieldValues<{
      id: string;
      teacher_id: string;
      title: string;
      institution: string;
      year_obtained: number | null;
      verification_status: "pending" | "approved" | "rejected";
    }>(db, COLLECTIONS.TEACHER_QUALIFICATIONS, "teacher_id", teacherIds),
  ]);

  const subjectMap: Record<string, Subject> = {};
  allSubjects.forEach((s) => {
    subjectMap[s.id] = s;
  });

  const tsByTeacher: Record<string, TeacherSubject[]> = {};
  allTeacherSubjects.forEach((ts) => {
    if (!teacherIds.includes(ts.teacher_id)) return;
    if (!tsByTeacher[ts.teacher_id]) tsByTeacher[ts.teacher_id] = [];
    tsByTeacher[ts.teacher_id].push({
      ...ts,
      subjects: subjectMap[ts.subject_id],
    });
  });

  const availByTeacher: Record<string, AvailabilitySlot[]> = {};
  allAvail.forEach((a) => {
    if (!opts?.includeAllAvailability && a.is_blocked) return;
    if (!availByTeacher[a.teacher_id]) availByTeacher[a.teacher_id] = [];
    availByTeacher[a.teacher_id].push(a);
  });

  const qualsByTeacher: Record<string, TeacherCatalogItem["qualifications"]> = {};
  allQuals.forEach((q) => {
    if (opts?.approvedQualificationsOnly !== false && q.verification_status !== "approved") return;
    if (!qualsByTeacher[q.teacher_id]) qualsByTeacher[q.teacher_id] = [];
    qualsByTeacher[q.teacher_id]!.push({
      id: q.id,
      title: q.title,
      institution: q.institution,
      year_obtained: q.year_obtained,
      verification_status: q.verification_status === "approved" ? "approved" : "pending",
    });
  });

  return teacherProfiles.map((t) => ({
    ...t,
    profiles: profileMap[t.id],
    teacher_subjects: tsByTeacher[t.id] ?? [],
    availability: availByTeacher[t.id] ?? [],
    qualifications: qualsByTeacher[t.id] ?? [],
  }));
}

export async function hydrateBookings(
  db: Firestore,
  bookings: Booking[],
  options: { includeEvents?: boolean } = {}
): Promise<Booking[]> {
  if (bookings.length === 0) return [];
  const bookingIds = bookings.map((b) => b.id);
  const profileIds = bookings.flatMap((b) => [b.student_id, b.teacher_id]);
  const subjectIds = bookings.map((b) => b.subject_id);

  const [profileMap, subjectMap, events] = await Promise.all([
    getDocsMapByIds<Profile>(db, COLLECTIONS.PROFILES, profileIds),
    getDocsMapByIds<Subject>(db, COLLECTIONS.SUBJECTS, subjectIds),
    options.includeEvents === false
      ? Promise.resolve([])
      : listByFieldValues<BookingEvent>(db, COLLECTIONS.BOOKING_EVENTS, "booking_id", bookingIds),
  ]);

  const eventsByBooking: Record<string, BookingEvent[]> = {};
  events
    .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0))
    .forEach((e) => {
      if (!eventsByBooking[e.booking_id]) eventsByBooking[e.booking_id] = [];
      eventsByBooking[e.booking_id].push(e);
    });

  return bookings.map((b) => ({
    ...b,
    student: profileMap[b.student_id],
    teacher: profileMap[b.teacher_id],
    subjects: subjectMap[b.subject_id],
    booking_events: eventsByBooking[b.id] ?? [],
  }));
}

export async function hydrateConversations(
  db: Firestore,
  conversations: Conversation[]
): Promise<Conversation[]> {
  if (conversations.length === 0) return [];
  const profileIds = conversations.flatMap((c) => [c.student_id, c.teacher_id]);
  const bookingIds = conversations.map((c) => c.booking_id);

  const [profileMap, bookingMap] = await Promise.all([
    getDocsMapByIds<Profile>(db, COLLECTIONS.PROFILES, profileIds),
    getDocsMapByIds<Booking>(db, COLLECTIONS.BOOKINGS, bookingIds),
  ]);

  const subjectMap = await getDocsMapByIds<Subject>(
    db,
    COLLECTIONS.SUBJECTS,
    Object.values(bookingMap).map((b) => b.subject_id)
  );

  return conversations.map((c) => {
    const b = c.booking_id ? bookingMap[c.booking_id] : undefined;
    return {
      ...c,
      student: profileMap[c.student_id],
      teacher: profileMap[c.teacher_id],
      bookings: b
        ? {
            id: b.id,
            booking_ref: b.booking_ref,
            status: b.status,
            start_at: b.start_at,
            subjects: subjectMap[b.subject_id],
          }
        : null,
    };
  });
}

export async function hydrateClasses(db: Firestore, classes: OnlineClass[]): Promise<OnlineClass[]> {
  if (classes.length === 0) return [];
  const [profileMap, subjectMap, bookingMap] = await Promise.all([
    getDocsMapByIds<Profile>(
      db,
      COLLECTIONS.PROFILES,
      classes.flatMap((c) => [c.student_id, c.teacher_id])
    ),
    getDocsMapByIds<Subject>(
      db,
      COLLECTIONS.SUBJECTS,
      classes.map((c) => c.subject_id)
    ),
    getDocsMapByIds<Booking>(
      db,
      COLLECTIONS.BOOKINGS,
      classes.map((c) => c.booking_id)
    ),
  ]);

  return classes.map((c) => {
    const b = bookingMap[c.booking_id];
    return {
      ...c,
      student: profileMap[c.student_id],
      teacher: profileMap[c.teacher_id],
      subjects: subjectMap[c.subject_id],
      bookings: b ? { booking_ref: b.booking_ref, status: b.status } : null,
    };
  });
}

export async function hydratePayments(db: Firestore, payments: Payment[]): Promise<Payment[]> {
  if (payments.length === 0) return [];
  const bookingMap = await getDocsMapByIds<Booking>(
    db,
    COLLECTIONS.BOOKINGS,
    payments.map((p) => p.booking_id)
  );
  const hydratedBookings = await hydrateBookings(db, Object.values(bookingMap), { includeEvents: false });
  const hydratedById: Record<string, Booking> = {};
  hydratedBookings.forEach((b) => {
    hydratedById[b.id] = b;
  });

  return payments.map((p) => ({
    ...p,
    bookings: hydratedById[p.booking_id] ?? null,
  }));
}

export async function hydrateReviews(db: Firestore, reviews: Review[]): Promise<Review[]> {
  if (reviews.length === 0) return [];
  const profileMap = await getDocsMapByIds<Profile>(
    db,
    COLLECTIONS.PROFILES,
    reviews.flatMap((r) => [r.student_id, r.teacher_id])
  );
  return reviews.map((r) => ({
    ...r,
    student: profileMap[r.student_id],
    teacher: profileMap[r.teacher_id],
  }));
}

export async function hydrateComplaints(db: Firestore, complaints: Complaint[]): Promise<Complaint[]> {
  if (complaints.length === 0) return [];
  const profileMap = await getDocsMapByIds<Profile>(
    db,
    COLLECTIONS.PROFILES,
    complaints.flatMap((c) => [c.reporter_id, c.reported_user_id])
  );
  return complaints.map((c) => ({
    ...c,
    reporter: profileMap[c.reporter_id],
    reported_user: c.reported_user_id ? profileMap[c.reported_user_id] ?? null : null,
  }));
}

export async function getActiveSubscriptionForUser(
  db: Firestore,
  userId: string
): Promise<UserSubscription | null> {
  const subs = await listCollection<UserSubscription>(db, COLLECTIONS.SUBSCRIPTIONS, {
    filters: [
      { field: "user_id", op: "==", value: userId },
      { field: "status", op: "==", value: "active" },
    ],
    limit: 1,
  });
  if (subs.length === 0) return null;
  const sub = subs[0];
  const plan = await getDocById<SubscriptionPlan>(db, COLLECTIONS.SUBSCRIPTION_PLANS, sub.plan_id);
  return {
    ...sub,
    subscription_plans: plan,
  };
}
