import { NextResponse } from "next/server";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { buildTablePdf } from "@/lib/export/documents";
import type { Payment } from "@/types/database";

export async function GET(request: Request) {
  const session = await getVerifiedServerSession(request);
  const profile = session.profile;
  if (!session.uid || !profile || profile.id !== session.uid || profile.status !== "active") {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (profile.role !== "teacher") {
    return NextResponse.json({ error: "Teacher access is required" }, { status: 403 });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Earnings export is unavailable" }, { status: 503 });

  try {
    const snapshot = await db.collection(COLLECTIONS.PAYMENTS)
      .where("teacher_id", "==", profile.id)
      .get();
    const payments = snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }) as Payment)
      .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
    const dateStamp = new Date().toISOString().slice(0, 10);
    const bytes = buildTablePdf({
      title: "MENTORA Teacher Earnings Statement (INR)",
      headers: [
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
        "CreatedAtUTC",
      ],
      rows: payments.map((payment) => [
        payment.id,
        payment.receipt_number || "",
        payment.booking_id,
        payment.provider,
        payment.payment_method || "card",
        Number(Number(payment.amount || 0).toFixed(2)),
        Number(Number(payment.platform_fee || 0).toFixed(2)),
        Number(Number(payment.teacher_payout || 0).toFixed(2)),
        payment.currency || "INR",
        payment.status,
        payment.created_at || "",
      ]),
    });

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="mentora-teacher-earnings-${dateStamp}.pdf"`,
      },
    });
  } catch (error) {
    console.error("[teacher/earnings/export] PDF generation failed:", error);
    return NextResponse.json({ error: "Could not create the earnings PDF" }, { status: 500 });
  }
}
