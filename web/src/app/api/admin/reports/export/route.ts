import { NextResponse } from "next/server";
import { requireActiveAdmin } from "@/lib/auth/adminApi";
import { buildExcelXlsx, buildTablePdf } from "@/lib/export/documents";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateBookings, hydrateTeachers, listCollection } from "@/lib/firebase/serverStore";
import type {
  AuditLog,
  Booking,
  Payment,
  Profile,
  StudentProfile,
  TeacherProfile,
} from "@/types/database";

export async function GET(request: Request) {
  const auth = await requireActiveAdmin(request);
  if (!auth.ok) return auth.response;

  const { db, adminProfile } = auth;
  const { searchParams } = new URL(request.url);
  const type = (searchParams.get("type") || "revenue").toLowerCase();
  const rawFormat = (searchParams.get("format") || "xlsx").toLowerCase();
  const format = rawFormat === "pdf" ? "pdf" : "xlsx";

  const dateStamp = new Date().toISOString().slice(0, 10);
  let title = "MENTORA Report";
  let headers: string[] = [];
  let rows: Array<Array<unknown>> = [];

  if (type === "revenue") {
    title = "MENTORA Revenue & Payments Report (INR)";
    const pays = await listCollection<Payment>(db, COLLECTIONS.PAYMENTS, {
      sortField: "created_at",
      sortDir: "desc",
    });

    headers = [
      "PaymentID",
      "ReceiptNo",
      "BookingID",
      "Provider",
      "Method",
      "Amount (INR)",
      "PlatformFee (INR)",
      "TeacherNet (INR)",
      "Currency",
      "Status",
      "VerifiedVia",
      "CreatedAt",
    ];
    rows = pays.map((p) => [
      p.id,
      p.receipt_number || "",
      p.booking_id,
      p.provider,
      p.payment_method || "card",
      Number(Number(p.amount).toFixed(2)),
      Number(Number(p.platform_fee).toFixed(2)),
      Number(Number(p.teacher_payout).toFixed(2)),
      p.currency || "INR",
      p.status,
      p.verified_via || "",
      p.created_at,
    ]);
  } else if (type === "bookings") {
    title = "MENTORA Bookings Report (INR)";
    const rawBks = await listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      sortField: "created_at",
      sortDir: "desc",
    });
    const bks = await hydrateBookings(db, rawBks);

    headers = [
      "BookingID",
      "BookingRef",
      "Subject",
      "Student",
      "Teacher",
      "ScheduledStartUTC",
      "DurationMin",
      "Total (INR)",
      "Refund (INR)",
      "Status",
    ];
    rows = bks.map((row) => [
      row.id,
      row.booking_ref || "",
      row.subjects?.name || "",
      row.student?.full_name || "Student",
      row.teacher?.full_name || "Teacher",
      row.start_at,
      Number(row.duration_minutes),
      Number(Number(row.total_amount).toFixed(2)),
      Number(Number(row.refund_amount ?? 0).toFixed(2)),
      row.status,
    ]);
  } else if (type === "teachers") {
    title = "MENTORA Teachers Directory Report (INR)";
    const rawTeachers = await listCollection<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, {
      sortField: "total_sessions",
      sortDir: "desc",
    });
    const teachers = await hydrateTeachers(db, rawTeachers);

    headers = [
      "TeacherID",
      "Name",
      "Headline",
      "Verification",
      "HourlyRate (INR)",
      "CommissionPct",
      "RatingAvg",
      "Reviews",
      "TotalSessions",
      "TotalStudents",
    ];
    rows = teachers.map((row) => [
      row.id,
      row.profiles?.full_name || "Educator",
      row.headline,
      row.verification_status,
      Number(Number(row.hourly_rate).toFixed(2)),
      Number(Number(row.commission_rate).toFixed(1)),
      Number(Number(row.rating_avg).toFixed(2)),
      Number(row.review_count),
      Number(row.total_sessions),
      Number(row.total_students),
    ]);
  } else if (type === "students") {
    title = "MENTORA Students Engagement Report";
    const [students, profiles] = await Promise.all([
      listCollection<StudentProfile>(db, COLLECTIONS.STUDENT_PROFILES, {
        sortField: "total_learning_minutes",
        sortDir: "desc",
      }),
      listCollection<Profile>(db, COLLECTIONS.PROFILES),
    ]);
    const pMap = Object.fromEntries(profiles.map((p) => [p.id, p]));

    headers = [
      "StudentID",
      "DisplayName",
      "Status",
      "GradeLevel",
      "Course",
      "AcademicYear",
      "CompletedSessions",
      "LearningMinutes",
      "StreakDays",
    ];
    rows = students.map((row) => [
      row.id,
      pMap[row.id]?.full_name || "Learner",
      pMap[row.id]?.status || "active",
      row.grade_level,
      row.course || "",
      row.academic_year || "",
      Number(row.total_sessions_completed),
      Number(row.total_learning_minutes),
      Number(row.streak_days),
    ]);
  } else if (type === "users") {
    title = "MENTORA Users Report";
    const users = await listCollection<Profile>(db, COLLECTIONS.PROFILES, {
      sortField: "created_at",
      sortDir: "desc",
    });

    headers = ["UserID", "FullName", "Role", "Status", "Timezone", "MFAEnabled", "JoinedAt"];
    rows = users.map((u) => [
      u.id,
      u.full_name || "Member",
      u.role,
      u.status,
      u.timezone,
      u.mfa_enabled ? "yes" : "no",
      u.created_at,
    ]);
  } else if (type === "audit") {
    title = "MENTORA Audit Trail Report";
    const logs = await listCollection<AuditLog>(db, COLLECTIONS.AUDIT_LOGS, {
      sortField: "created_at",
      sortDir: "desc",
      limit: 500,
    });

    headers = ["LogID", "ActorID", "ActorRole", "Action", "EntityType", "EntityID", "TimestampUTC"];
    rows = logs.map((l) => [
      l.id,
      l.actor_id || "",
      l.actor_role || "system",
      l.action,
      l.entity_type,
      l.entity_id || "",
      l.created_at,
    ]);
  } else {
    return NextResponse.json({ error: "Unsupported report export type" }, { status: 400 });
  }

  const filename = `mentora-${type}-${dateStamp}.${format}`;
  const bytes =
    format === "pdf"
      ? buildTablePdf({ title, headers, rows })
      : buildExcelXlsx({ sheetName: type, headers, rows });

  const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
  await aRef.set({
    id: aRef.id,
    actor_id: adminProfile.id,
    actor_role: "admin",
    action: "report.exported",
    entity_type: "report",
    entity_id: type,
    new_data: { filename, format },
    created_at: new Date().toISOString(),
  });

  const payload = Buffer.from(bytes);
  return new NextResponse(payload, {
    status: 200,
    headers: {
      "Content-Type":
        format === "pdf"
          ? "application/pdf"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
