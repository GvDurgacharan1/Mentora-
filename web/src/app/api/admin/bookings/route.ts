import { NextResponse } from "next/server";
import { requireActiveAdmin } from "@/lib/auth/adminApi";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { cancelBookingAtomic, DomainTransactionError, processRefundAtomic } from "@/lib/firebase/transactions";

export async function POST(request: Request) {
  const auth = await requireActiveAdmin(request);
  if (!auth.ok) return auth.response;

  const { db, adminProfile } = auth;

  try {
    const body = await request.json();
    const { action } = body;

    if (action === "admin_cancel") {
      const bookingId = String(body.bookingId || "");
      const reason = String(body.reason || "Cancelled by MENTORA administrator").trim();
      const refundPercent = Math.min(100, Math.max(0, Number(body.refundPercent ?? 100)));

      if (!bookingId) {
        return NextResponse.json({ error: "bookingId is required" }, { status: 400 });
      }

      const updatedBooking = await cancelBookingAtomic(db, {
        bookingId,
        actorId: adminProfile.id,
        actorRole: "admin",
        reason,
        overrideRefundPercent: refundPercent,
      });

      return NextResponse.json({ ok: true, booking: updatedBooking });
    }

    if (action === "approve_refund" || action === "reject_refund") {
      const refundId = String(body.refundId || "");
      if (!refundId) {
        return NextResponse.json({ error: "refundId is required" }, { status: 400 });
      }

      const updated = await processRefundAtomic(db, {
        refundId,
        adminId: adminProfile.id,
        status: action === "approve_refund" ? "approved" : "rejected",
      });

      return NextResponse.json({ ok: true, refund: updated });
    }

    if (action === "investigate_complaint") {
      const complaintId = String(body.complaintId || "");
      const status = String(body.status || "investigating");
      const resolutionNotes = String(body.resolutionNotes || "").trim();
      if (!complaintId || !["investigating", "resolved", "dismissed"].includes(status)) {
        return NextResponse.json({ error: "Valid complaintId and status required" }, { status: 400 });
      }

      const compRef = db.collection(COLLECTIONS.COMPLAINTS).doc(complaintId);
      const snap = await compRef.get();
      if (!snap.exists) {
        return NextResponse.json({ error: "Complaint not found" }, { status: 404 });
      }

      const now = new Date().toISOString();
      const patch = {
        status,
        resolution_notes: resolutionNotes || `Marked ${status} by admin`,
        assigned_admin_id: adminProfile.id,
        resolved_at: status === "resolved" ? now : null,
      };
      await compRef.update(patch);

      const auditRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
      await auditRef.set({
        id: auditRef.id,
        actor_id: adminProfile.id,
        actor_role: "admin",
        action: `complaint.${status}`,
        entity_type: "complaint",
        entity_id: complaintId,
        new_data: { resolution_notes: patch.resolution_notes },
        created_at: now,
      });

      return NextResponse.json({ ok: true, complaint: { id: complaintId, ...snap.data(), ...patch } });
    }

    return NextResponse.json({ error: "Unknown booking admin action" }, { status: 400 });
  } catch (err) {
    if (err instanceof DomainTransactionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json({ error: "Invalid admin booking request" }, { status: 400 });
  }
}
