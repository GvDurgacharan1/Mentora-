import { NextResponse } from "next/server";
import { requireActiveAdmin } from "@/lib/auth/adminApi";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { adminDecideTeacherVerificationAtomic, DomainTransactionError } from "@/lib/firebase/transactions";

export async function POST(request: Request) {
  const auth = await requireActiveAdmin(request);
  if (!auth.ok) return auth.response;

  const { db, adminAuth, adminProfile } = auth;

  try {
    const body = await request.json();

    if (body.action === "decide_qualification") {
      const qualId = String(body.qualificationId || "");
      const qualDecision = body.decision === "approved" ? "approved" : "rejected";
      if (!qualId) {
        return NextResponse.json({ error: "qualificationId is required" }, { status: 400 });
      }
      const now = new Date().toISOString();
      const qRef = db.collection(COLLECTIONS.TEACHER_QUALIFICATIONS).doc(qualId);
      const qSnap = await qRef.get();
      if (!qSnap.exists) {
        return NextResponse.json({ error: "Qualification record not found" }, { status: 404 });
      }
      await qRef.update({
        verification_status: qualDecision,
        reviewed_by: adminProfile.id,
        reviewed_at: now,
      });

      const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
      await aRef.set({
        id: aRef.id,
        actor_id: adminProfile.id,
        actor_role: "admin",
        action: `qualification.${qualDecision}`,
        entity_type: "teacher_qualification",
        entity_id: qualId,
        new_data: { verification_status: qualDecision },
        created_at: now,
      });

      return NextResponse.json({
        ok: true,
        qualification: { id: qualId, ...qSnap.data(), verification_status: qualDecision },
      });
    }

    const { teacherId, decision, reason = "", requestedDocuments = [] } = body;
    if (!teacherId || !["approved", "rejected", "documents_requested"].includes(decision)) {
      return NextResponse.json(
        { error: "teacherId and decision ('approved' | 'rejected' | 'documents_requested') are required" },
        { status: 400 }
      );
    }

    const cleanNote = typeof reason === "string" ? reason.trim() : "";
    if (["rejected", "documents_requested"].includes(decision) && !cleanNote) {
      return NextResponse.json(
        { error: "Please provide clear review notes or list of required documents." },
        { status: 400 }
      );
    }

    const res = await adminDecideTeacherVerificationAtomic(db, adminAuth, {
      teacherId: String(teacherId),
      adminId: adminProfile.id,
      decision,
      reason: cleanNote,
      requestedDocuments: Array.isArray(requestedDocuments) ? requestedDocuments.map(String) : [],
    });

    return NextResponse.json({
      ok: true,
      decision,
      verificationStatus: res.verificationStatus,
      accountStatus: res.accountStatus,
    });
  } catch (err) {
    if (err instanceof DomainTransactionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json({ error: "Invalid verification request" }, { status: 400 });
  }
}
