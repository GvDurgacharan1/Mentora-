import { NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";

export async function POST(request: Request) {
  const db = getAdminDb();
  const adminAuth = getAdminAuth();
  if (!db || !adminAuth) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid || !session.profile) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (session.profile.role !== "teacher") {
    return NextResponse.json({ error: "Teacher role required" }, { status: 403 });
  }

  try {
    const {
      note = "Updated credentials and resubmitted for verification.",
      headline,
      bio,
      qualification,
      qualificationTitle,
      institution,
    } = await request.json();

    const now = new Date().toISOString();
    const tpRef = db.collection(COLLECTIONS.TEACHER_PROFILES).doc(session.uid);
    const pRef = db.collection(COLLECTIONS.PROFILES).doc(session.uid);

    const tpPatch: Record<string, unknown> = {
      verification_status: "pending",
      resubmitted_at: now,
      verification_notes: String(note),
      updated_at: now,
    };
    if (typeof headline === "string" && headline.trim()) tpPatch.headline = headline.trim();
    if (typeof bio === "string" && bio.trim()) tpPatch.bio = bio.trim();
    if (typeof qualification === "string" && qualification.trim()) {
      tpPatch.primary_qualification = qualification.trim();
    }

    await tpRef.update(tpPatch);
    await pRef.update({
      status: "pending_verification",
      updated_at: now,
    });

    if (qualificationTitle) {
      const qRef = db.collection(COLLECTIONS.TEACHER_QUALIFICATIONS).doc();
      await qRef.set({
        id: qRef.id,
        teacher_id: session.uid,
        title: String(qualificationTitle).trim(),
        institution: String(institution || "Updated Institution").trim(),
        field_of_study: "Academic Instruction",
        year_obtained: null,
        document_path: null,
        verification_status: "pending",
        reviewer_notes: null,
        created_at: now,
      });
    }

    const histRef = db.collection(COLLECTIONS.TEACHER_VERIFICATION_HISTORY).doc();
    await histRef.set({
      id: histRef.id,
      teacher_id: session.uid,
      admin_id: null,
      decision: "under_review",
      notes: `Teacher resubmitted: ${String(note).trim()}`,
      requested_documents: [],
      created_at: now,
    });

    await adminAuth.setCustomUserClaims(session.uid, {
      role: "teacher",
      status: "pending_verification",
    });

    return NextResponse.json({ ok: true, verification_status: "pending" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to resubmit verification" },
      { status: 400 }
    );
  }
}
