import { NextResponse } from "next/server";
import { requireActiveAdmin } from "@/lib/auth/adminApi";
import { COLLECTIONS } from "@/lib/firebase/collections";

type DataRow = Record<string, unknown> & { id: string };

function serialize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === "object") {
    const possibleTimestamp = value as { toDate?: () => Date };
    if (typeof possibleTimestamp.toDate === "function") {
      return possibleTimestamp.toDate().toISOString();
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, serialize(entry)])
    );
  }
  return value;
}

function rowSort(a: DataRow, b: DataRow, field: string) {
  const aValue = String(a[field] || "");
  const bValue = String(b[field] || "");
  return aValue < bValue ? 1 : aValue > bValue ? -1 : 0;
}

export async function GET(request: Request) {
  const auth = await requireActiveAdmin(request);
  if (!auth.ok) return auth.response;

  const { db, adminProfile } = auth;
  const view = new URL(request.url).searchParams.get("view") || "";

  const read = async (collectionName: string, max = 500): Promise<DataRow[]> => {
    const snapshot = await db.collection(collectionName).limit(max).get();
    return snapshot.docs.map((item) => ({
      ...(serialize(item.data()) as Record<string, unknown>),
      id: item.id,
    }));
  };

  try {
    if (view === "management") {
      const [users, students, teacherProfiles, qualifications] = await Promise.all([
        read(COLLECTIONS.PROFILES, 1000),
        read(COLLECTIONS.STUDENT_PROFILES, 1000),
        read(COLLECTIONS.TEACHER_PROFILES, 1000),
        read(COLLECTIONS.TEACHER_QUALIFICATIONS, 1000),
      ]);
      const userMap = new Map(users.map((user) => [user.id, user]));
      const studentMap = new Map(students.map((student) => [student.id, student]));
      const teachers = teacherProfiles.map((teacher) => ({
        ...teacher,
        profiles: userMap.get(teacher.id) || null,
      }));
      const qualificationsWithProfiles = qualifications.map((qualification) => ({
        ...qualification,
        profiles: userMap.get(String(qualification.teacher_id || "")) || null,
      }));
      const studentRows = users
        .filter((user) => user.role === "student")
        .map((user) => ({ ...user, student_profile: studentMap.get(user.id) || null }));
      return NextResponse.json({ ok: true, users, students: studentRows, teachers, qualifications: qualificationsWithProfiles });
    }

    if (view === "bookings") {
      const [items, users, subjects] = await Promise.all([
        read(COLLECTIONS.BOOKINGS, 1000),
        read(COLLECTIONS.PROFILES, 1000),
        read(COLLECTIONS.SUBJECTS, 1000),
      ]);
      const userMap = new Map(users.map((user) => [user.id, user]));
      const subjectMap = new Map(subjects.map((subject) => [subject.id, subject]));
      const hydrated = items.map((booking) => ({
        ...booking,
        student: userMap.get(String(booking.student_id || "")) || null,
        teacher: userMap.get(String(booking.teacher_id || "")) || null,
        subject: subjectMap.get(String(booking.subject_id || "")) || null,
      }));
      return NextResponse.json({ ok: true, items: hydrated.sort((a, b) => rowSort(a, b, "start_at")) });
    }

    if (view === "classes") {
      const [items, users] = await Promise.all([
        read(COLLECTIONS.CLASSES, 1000),
        read(COLLECTIONS.PROFILES, 1000),
      ]);
      const userMap = new Map(users.map((user) => [user.id, user]));
      const hydrated = items.map((classRow) => ({
        ...classRow,
        student: userMap.get(String(classRow.student_id || "")) || null,
        teacher: userMap.get(String(classRow.teacher_id || "")) || null,
      }));
      return NextResponse.json({ ok: true, items: hydrated.sort((a, b) => rowSort(a, b, "start_at")) });
    }

    if (view === "payments") {
      const [items, refunds, payouts, teachers, users] = await Promise.all([
        read(COLLECTIONS.PAYMENTS, 1000),
        read(COLLECTIONS.REFUNDS, 1000),
        read(COLLECTIONS.PAYOUTS, 1000),
        read(COLLECTIONS.TEACHER_PROFILES, 1000),
        read(COLLECTIONS.PROFILES, 1000),
      ]);
      const userMap = new Map(users.map((user) => [user.id, user]));
      return NextResponse.json({
        ok: true,
        items: items.sort((a, b) => rowSort(a, b, "created_at")),
        refunds: refunds.sort((a, b) => rowSort(a, b, "created_at")),
        payouts: payouts.sort((a, b) => rowSort(a, b, "created_at")),
        teachers: teachers.map((teacher) => ({ ...teacher, profiles: userMap.get(teacher.id) || null })),
      });
    }

    if (view === "commissions") {
      const [items, users] = await Promise.all([
        read(COLLECTIONS.TEACHER_PROFILES, 1000),
        read(COLLECTIONS.PROFILES, 1000),
      ]);
      const userMap = new Map(users.map((user) => [user.id, user]));
      return NextResponse.json({
        ok: true,
        items: items.map((teacher) => ({ ...teacher, profiles: userMap.get(teacher.id) || null })),
      });
    }

    if (view === "notifications") {
      const items = (await read(COLLECTIONS.NOTIFICATIONS, 1000))
        .filter((item) => item.user_id === adminProfile.id)
        .sort((a, b) => rowSort(a, b, "created_at"));
      return NextResponse.json({ ok: true, items });
    }

    if (view === "reports") {
      const [users, teachers, bookings, payments, payouts, refunds, subjects, studentProfiles] = await Promise.all([
        read(COLLECTIONS.PROFILES, 2000),
        read(COLLECTIONS.TEACHER_PROFILES, 2000),
        read(COLLECTIONS.BOOKINGS, 2000),
        read(COLLECTIONS.PAYMENTS, 2000),
        read(COLLECTIONS.PAYOUTS, 2000),
        read(COLLECTIONS.REFUNDS, 2000),
        read(COLLECTIONS.SUBJECTS, 1000),
        read(COLLECTIONS.STUDENT_PROFILES, 2000),
      ]);
      const paid = payments.filter((item) => item.status === "paid");
      const sum = (rows: DataRow[], field: string) => rows.reduce((total, item) => total + Number(item[field] || 0), 0);
      const bookingStatus: Record<string, number> = {};
      bookings.forEach((item) => {
        const status = String(item.status || "unknown");
        bookingStatus[status] = (bookingStatus[status] || 0) + 1;
      });
      const paymentStatus: Record<string, number> = {};
      payments.forEach((item) => {
        const status = String(item.status || "unknown");
        paymentStatus[status] = (paymentStatus[status] || 0) + 1;
      });
      const subjectMap = new Map(subjects.map((subject) => [subject.id, String(subject.name || "Subject")]));
      const bookingsBySubject = new Map<string, number>();
      bookings.forEach((booking) => {
        const id = String(booking.subject_id || "");
        if (id) bookingsBySubject.set(id, (bookingsBySubject.get(id) || 0) + 1);
      });
      const popularSubjects = Array.from(bookingsBySubject.entries())
        .map(([id, count]) => ({ id, name: subjectMap.get(id) || "Subject", bookings: count }))
        .sort((a, b) => b.bookings - a.bookings)
        .slice(0, 8);
      const completedBookingIds = new Set(bookings.filter((item) => item.status === "completed").map((item) => item.id));
      const completedNet = paid
        .filter((item) => completedBookingIds.has(String(item.booking_id || "")))
        .reduce((total, item) => total + Number(item.teacher_payout || 0), 0);
      const processedRefunds = sum(refunds.filter((item) => item.status === "processed"), "amount");
      const paidPayouts = sum(payouts.filter((item) => item.status === "paid"), "amount");
      return NextResponse.json({
        ok: true,
        stats: {
          users: users.length,
          students: users.filter((item) => item.role === "student").length,
          teachers: users.filter((item) => item.role === "teacher").length,
          activeUsers: users.filter((item) => item.status === "active").length,
          verifiedTeachers: teachers.filter((item) => item.verification_status === "approved").length,
          pendingTeachers: teachers.filter((item) => ["pending", "under_review"].includes(String(item.verification_status))).length,
          bookings: bookings.length,
          completedBookings: bookingStatus.completed || 0,
          cancelledBookings: bookingStatus.cancelled || 0,
          grossPaid: sum(paid, "amount"),
          platformCommission: sum(paid, "platform_fee"),
          teacherPayouts: sum(payouts.filter((item) => item.status === "paid"), "amount"),
          pendingRefunds: refunds.filter((item) => item.status === "pending").length,
          pendingPayouts: Math.max(0, completedNet - processedRefunds - paidPayouts),
          completedSessions: sum(studentProfiles, "total_sessions_completed"),
          learningMinutes: sum(studentProfiles, "total_learning_minutes"),
        },
        bookingStatus,
        paymentStatus,
        popularSubjects,
      });
    }

    const collections: Record<string, string> = {
      subjects: COLLECTIONS.SUBJECTS,
      complaints: COLLECTIONS.COMPLAINTS,
      reviews: COLLECTIONS.REVIEWS,
      content: COLLECTIONS.ANNOUNCEMENTS,
      audit: COLLECTIONS.AUDIT_LOGS,
    };
    const collectionName = collections[view];
    if (!collectionName) {
      return NextResponse.json({ error: "Unsupported mobile admin view." }, { status: 400 });
    }
    const items = await read(collectionName, 1000);
    const dateField = view === "audit" ? "created_at" : "created_at";
    items.sort((a, b) => rowSort(a, b, dateField));
    if (view === "content") {
      const cmsSnapshot = await db.collection(COLLECTIONS.SYSTEM_SETTINGS).doc("cms_homepage_content").get();
      const cmsValue = cmsSnapshot.exists ? serialize(cmsSnapshot.data()?.value) : null;
      return NextResponse.json({ ok: true, items, cms: cmsValue });
    }
    return NextResponse.json({ ok: true, items });
  } catch (error) {
    console.error(`[admin/mobile-data] ${view} read failed:`, error);
    return NextResponse.json({ error: "Could not load admin data. Refresh and try again." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireActiveAdmin(request);
  if (!auth.ok) return auth.response;

  const { db, adminProfile } = auth;
  try {
    const body = await request.json();
    const action = String(body.action || "");
    const now = new Date().toISOString();

    if (action === "mark_notification_read") {
      const id = String(body.id || "");
      if (!id) return NextResponse.json({ error: "Notification id is required." }, { status: 400 });
      const ref = db.collection(COLLECTIONS.NOTIFICATIONS).doc(id);
      const snapshot = await ref.get();
      if (!snapshot.exists || snapshot.data()?.user_id !== adminProfile.id) {
        return NextResponse.json({ error: "Notification not found." }, { status: 404 });
      }
      await ref.update({ is_read: true, read_at: now });
      return NextResponse.json({ ok: true });
    }

    if (action === "mark_all_notifications_read") {
      const snapshot = await db.collection(COLLECTIONS.NOTIFICATIONS)
        .where("user_id", "==", adminProfile.id)
        .get();
      const batch = db.batch();
      const unread = snapshot.docs.filter((item) => item.data().is_read !== true);
      unread.forEach((item) => {
        batch.update(item.ref, { is_read: true, read_at: now });
      });
      if (unread.length) await batch.commit();
      return NextResponse.json({ ok: true, count: unread.length });
    }

    return NextResponse.json({ error: "Unsupported mobile notification action." }, { status: 400 });
  } catch (error) {
    console.error("[admin/mobile-data] notification update failed:", error);
    return NextResponse.json({ error: "Could not update notifications." }, { status: 500 });
  }
}

