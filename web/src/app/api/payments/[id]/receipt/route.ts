import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { getDocById } from "@/lib/firebase/serverStore";
import type { Booking, Payment, Profile, Subject } from "@/types/database";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid || !session.profile) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const payment = await getDocById<Payment>(db, COLLECTIONS.PAYMENTS, id);
  if (!payment) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  const allowed =
    payment.student_id === session.uid ||
    payment.teacher_id === session.uid ||
    session.profile.role === "admin";
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden receipt access" }, { status: 403 });
  }

  const [bookingInfo, studentInfo, teacherInfo] = await Promise.all([
    getDocById<Booking>(db, COLLECTIONS.BOOKINGS, payment.booking_id),
    getDocById<Profile>(db, COLLECTIONS.PROFILES, payment.student_id),
    getDocById<Profile>(db, COLLECTIONS.PROFILES, payment.teacher_id),
  ]);

  const subjectInfo = bookingInfo
    ? await getDocById<Subject>(db, COLLECTIONS.SUBJECTS, bookingInfo.subject_id)
    : null;

  const receiptNo = payment.receipt_number || `RCPT-${payment.id.slice(0, 8).toUpperCase()}`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>MENTORA Receipt ${receiptNo}</title>
  <style>
    body { font-family: Arial, sans-serif; background: #f4f7fc; color: #0f172a; padding: 32px; }
    .card { max-width: 640px; margin: 0 auto; background: #ffffff; border: 1px solid #dbeafe; border-radius: 16px; padding: 32px; }
    .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 16px; }
    .brand { font-size: 22px; font-weight: 800; color: #1e3a8a; }
    .badge { background: #ecfdf5; color: #047857; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; text-transform: uppercase; }
    .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px dashed #e2e8f0; font-size: 14px; }
    .total { font-size: 18px; font-weight: 800; color: #1d4ed8; padding-top: 12px; }
    .foot { margin-top: 24px; font-size: 11px; color: #64748b; }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <div>
        <div class="brand">MENTORA</div>
        <div style="font-size: 12px; color: #64748b;">Official Payment Receipt • Learn Better. Connect Smarter.</div>
      </div>
      <span class="badge">${payment.status}</span>
    </div>
    <h2 style="margin-top: 20px; font-size: 16px;">Receipt #${receiptNo}</h2>
    <div class="row"><span>Booking Reference</span><strong>${bookingInfo?.booking_ref || payment.booking_id}</strong></div>
    <div class="row"><span>Subject</span><strong>${subjectInfo?.name || "Tutoring Session"}</strong></div>
    <div class="row"><span>Student</span><span>${studentInfo?.full_name || studentInfo?.email || "Student"}</span></div>
    <div class="row"><span>Educator</span><span>${teacherInfo?.full_name || teacherInfo?.email || "Teacher"}</span></div>
    <div class="row"><span>Session Duration</span><span>${bookingInfo?.duration_minutes || 60} minutes</span></div>
    <div class="row"><span>Gateway & Method</span><strong style="text-transform: uppercase;">${payment.provider} (${payment.payment_method || "upi"})</strong></div>
    <div class="row"><span>Provider Transaction ID</span><code>${payment.provider_payment_id || "pending"}</code></div>
    <div class="row"><span>Verification Source</span><span>${payment.verified_via || "server"}</span></div>
    <div class="row"><span>Paid At</span><span>${payment.paid_at ? new Date(payment.paid_at).toUTCString() : new Date(payment.created_at).toUTCString()}</span></div>
    <div class="row total"><span>Total Amount</span><span>₹${Number(payment.amount).toFixed(2)} ${payment.currency || "INR"}</span></div>
    <div class="foot">This receipt was generated securely by MENTORA from an immutable Firebase server ledger. No raw card details are stored on MENTORA servers.</div>
  </div>
</body>
</html>`;

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `attachment; filename="MENTORA-Receipt-${receiptNo}.html"`,
    },
  });
}
