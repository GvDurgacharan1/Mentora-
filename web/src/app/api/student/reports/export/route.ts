import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateBookings, listCollection } from "@/lib/firebase/serverStore";
import { buildTablePdf } from "@/lib/export/documents";
import { getStudentLearningMetrics } from "@/lib/student/learningMetrics";
import type { Booking, Payment } from "@/types/database";

export async function GET(request: Request) {
  const session = await getVerifiedServerSession(request);
  if (
    !session.uid ||
    !session.profile ||
    session.profile.id !== session.uid ||
    session.profile.status !== "active" ||
    session.profile.role !== "student"
  ) {
    return NextResponse.json({ error: "Active student sign-in is required" }, { status: 401 });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Student report export is unavailable" }, { status: 503 });

  try {
    const [rawBookings, payments, metrics] = await Promise.all([
      listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
        filters: [{ field: "student_id", op: "==", value: session.uid }],
        limit: 500,
      }),
      listCollection<Payment>(db, COLLECTIONS.PAYMENTS, {
        filters: [{ field: "student_id", op: "==", value: session.uid }],
        limit: 500,
      }),
      getStudentLearningMetrics(db, session.uid),
    ]);
    const bookings = await hydrateBookings(db, rawBookings);
    bookings.sort((a, b) => b.start_at.localeCompare(a.start_at));
    payments.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const dateStamp = new Date().toISOString().slice(0, 10);
    const bytes = buildTablePdf({
      title: "MENTORA Student Learning Summary",
      subtitle: `${session.profile.full_name || session.profile.email} | ${metrics.completedSessions} attended sessions | ${metrics.totalLearningMinutes} verified minutes`,
      headers: ["Date (UTC)", "Booking", "Subject", "Teacher", "Duration (min)", "Amount (INR)", "Status", "Payment"],
      rows: bookings.map((booking) => {
        const payment = payments.find((item) => item.booking_id === booking.id && item.status === "paid");
        return [
          booking.start_at,
          booking.booking_ref || booking.id,
          booking.subjects?.name || "Tutoring Session",
          booking.teacher?.full_name || "Teacher",
          Number(booking.duration_minutes || 0),
          Number(Number(booking.total_amount || 0).toFixed(2)),
          booking.status,
          payment?.receipt_number || payment?.status || "—",
        ];
      }),
    });

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="mentora-student-summary-${dateStamp}.pdf"`,
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("[student/reports/export] PDF generation failed:", error);
    return NextResponse.json({ error: "Could not create the student report PDF" }, { status: 500 });
  }
}
