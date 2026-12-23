import { NextResponse } from "next/server";
import { getAdminAuth, getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { COLLECTIONS, STORAGE_BUCKETS } from "@/lib/firebase/collections";
import {
  sanitizePublicRegistrationRole,
  validateStudentRegistration,
  validateTeacherRegistration,
} from "@/lib/auth/validation";

function parseStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((s) => String(s).trim()).filter(Boolean);
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map((s) => String(s).trim()).filter(Boolean);
      } catch {
        // Fallback to comma split
      }
    }
    return trimmed
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

async function uploadToFirebaseStorage(
  path: string,
  file: File | null,
  makePublic = false
): Promise<string | null> {
  if (!file || file.size === 0) return null;
  const storage = getAdminStorage();
  if (!storage) return null;

  try {
    const bucket = storage.bucket();
    const buffer = Buffer.from(await file.arrayBuffer());
    const fileRef = bucket.file(path);
    await fileRef.save(buffer, {
      contentType: file.type || "application/octet-stream",
      resumable: false,
    });
    if (makePublic) {
      await fileRef.makePublic().catch(() => undefined);
      return `https://storage.googleapis.com/${bucket.name}/${path}`;
    }
    return path;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const adminAuth = getAdminAuth();
  const db = getAdminDb();

  if (!adminAuth || !db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  let createdUid: string | null = null;

  try {
    const contentType = request.headers.get("content-type") || "";
    let fields: Record<string, unknown> = {};
    let profileImageFile: File | null = null;
    let documentFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      for (const [key, value] of formData.entries()) {
        if (value instanceof File) {
          if ((key === "profileImage" || key === "avatar") && value.size > 0) profileImageFile = value;
          if ((key === "verificationDocument" || key === "verificationDoc") && value.size > 0)
            documentFile = value;
        } else {
          fields[key] = value;
        }
      }
    } else {
      fields = (await request.json()) as Record<string, unknown>;
    }

    const safeRole = sanitizePublicRegistrationRole(
      typeof fields.role === "string" ? fields.role : undefined
    );
    const fullName = String(fields.fullName || "").trim();
    const email = String(fields.email || "").trim().toLowerCase();
    const phone = String(fields.phone || "").trim();
    const password = String(fields.password || "");
    const bio = String(fields.bio || "").trim();

    const preferredSubjects = parseStringArray(fields.preferredSubjects);
    const teacherSubjectsList = parseStringArray(fields.subjects);
    const languagesList = parseStringArray(fields.languages);

    if (safeRole === "student") {
      const errMsg = validateStudentRegistration({
        fullName,
        email,
        phone,
        password,
        schoolOrInstitution: String(fields.schoolOrInstitution || ""),
        course: String(fields.course || ""),
        gradeLevel: String(fields.gradeLevel || ""),
        academicYear: String(fields.academicYear || ""),
        preferredSubjects,
      });
      if (errMsg) {
        return NextResponse.json({ error: errMsg }, { status: 400 });
      }
    } else {
      const mode = String(fields.teachingMode || "online");
      const safeMode =
        mode === "in_person" || mode === "hybrid" || mode === "online" ? mode : "online";
      const errMsg = validateTeacherRegistration({
        fullName,
        email,
        phone,
        password,
        qualification: String(fields.qualification || fields.headline || ""),
        yearsExperience: Number(fields.yearsExperience ?? 0),
        bio,
        subjects: teacherSubjectsList,
        languages: languagesList,
        hourlyRate: Number(fields.hourlyRate ?? 0),
        teachingMode: safeMode,
        availabilitySummary: String(fields.availabilitySummary || ""),
      });
      if (errMsg) {
        return NextResponse.json({ error: errMsg }, { status: 400 });
      }
    }

    const userRecord = await adminAuth.createUser({
      email,
      password,
      displayName: fullName,
      emailVerified: false,
      disabled: false,
    });
    createdUid = userRecord.uid;

    const accountStatus = safeRole === "teacher" ? "pending_verification" : "active";
    await adminAuth.setCustomUserClaims(createdUid, {
      role: safeRole,
      status: accountStatus,
    });

    let avatarUrl: string | null = null;
    if (profileImageFile) {
      const ext = profileImageFile.name.split(".").pop() || "jpg";
      avatarUrl = await uploadToFirebaseStorage(
        `${STORAGE_BUCKETS.AVATARS_PREFIX}/${createdUid}/avatar.${ext}`,
        profileImageFile,
        true
      );
    }

    let documentPath: string | null = null;
    if (safeRole === "teacher" && documentFile) {
      const ext = documentFile.name.split(".").pop() || "pdf";
      documentPath = await uploadToFirebaseStorage(
        `${STORAGE_BUCKETS.TEACHER_DOCUMENTS_PREFIX}/${createdUid}/${Date.now()}-credential.${ext}`,
        documentFile,
        false
      );
    }

    const now = new Date().toISOString();

    await db.collection(COLLECTIONS.PROFILES).doc(createdUid).set({
      id: createdUid,
      email,
      full_name: fullName,
      avatar_url: avatarUrl,
      phone: phone || null,
      role: safeRole,
      status: accountStatus,
      timezone: String(fields.timezone || "UTC"),
      preferred_theme: "light",
      bio,
      mfa_enabled: false,
      created_at: now,
      updated_at: now,
    });

    if (safeRole === "student") {
      await db.collection(COLLECTIONS.STUDENT_PROFILES).doc(createdUid).set({
        id: createdUid,
        grade_level: String(fields.gradeLevel || "").trim(),
        course: String(fields.course || "").trim(),
        academic_year: String(fields.academicYear || "").trim(),
        school_or_institution: String(fields.schoolOrInstitution || "").trim(),
        preferred_subjects: preferredSubjects,
        learning_goals: String(fields.learningGoals || "").trim(),
        guardian_contact: null,
        profile_completed: Boolean(fields.schoolOrInstitution && fields.course && fields.gradeLevel),
        total_sessions_completed: 0,
        total_learning_minutes: 0,
        streak_days: 0,
        created_at: now,
        updated_at: now,
      });
    } else {
      const hourlyRate = Number(fields.hourlyRate ?? 35);
      const qualificationTitle = String(fields.qualification || fields.headline || "").trim();
      const institution = String(fields.institution || "").trim();

      await db.collection(COLLECTIONS.TEACHER_PROFILES).doc(createdUid).set({
        id: createdUid,
        headline: String(fields.headline || qualificationTitle).trim(),
        bio,
        primary_qualification: qualificationTitle,
        teaching_methodology: "",
        years_experience: Number(fields.yearsExperience ?? 1),
        hourly_rate: hourlyRate,
        currency: "INR",
        teaching_mode: String(fields.teachingMode || "online"),
        preferred_subjects: teacherSubjectsList,
        availability_summary: String(fields.availabilitySummary || "").trim(),
        verification_status: "pending",
        verification_notes: documentPath
          ? "Verification document uploaded and awaiting admin review."
          : "Awaiting administrator credential verification.",
        rejection_reason: null,
        resubmitted_at: null,
        profile_completed: true,
        verified_by: null,
        verified_at: null,
        rating_avg: 0,
        review_count: 0,
        total_students: 0,
        total_sessions: 0,
        commission_rate: 15,
        payout_account_json: {},
        languages: languagesList.length > 0 ? languagesList : ["English"],
        is_featured: false,
        created_at: now,
        updated_at: now,
      });

      if (qualificationTitle) {
        const qualRef = db.collection(COLLECTIONS.TEACHER_QUALIFICATIONS).doc();
        await qualRef.set({
          id: qualRef.id,
          teacher_id: createdUid,
          title: qualificationTitle,
          institution: institution || "Verified University / Institution",
          field_of_study: teacherSubjectsList[0] || "Academic Instruction",
          year_obtained: fields.yearObtained ? Number(fields.yearObtained) : null,
          document_path: documentPath,
          verification_status: "pending",
          reviewer_notes: null,
          created_at: now,
        });
      }

      if (teacherSubjectsList.length > 0) {
        const subSnap = await db.collection(COLLECTIONS.SUBJECTS).get();
        const lowerTargets = new Set(teacherSubjectsList.map((s) => s.toLowerCase()));
        for (const subDoc of subSnap.docs) {
          const sName = String(subDoc.data().name || "").toLowerCase();
          if (lowerTargets.has(sName)) {
            const tsRef = db.collection(COLLECTIONS.TEACHER_SUBJECTS).doc();
            await tsRef.set({
              id: tsRef.id,
              teacher_id: createdUid,
              subject_id: subDoc.id,
              hourly_rate: hourlyRate,
              proficiency_level: "all_levels",
              description: `${subDoc.data().name} personalized instruction`,
              is_active: true,
            });
          }
        }
      }

      for (const day of [1, 2, 3, 4, 5]) {
        const avRef = db.collection(COLLECTIONS.AVAILABILITY).doc();
        await avRef.set({
          id: avRef.id,
          teacher_id: createdUid,
          day_of_week: day,
          specific_date: null,
          start_time: "09:00",
          end_time: "17:00",
          timezone: "UTC",
          is_recurring: true,
          is_blocked: false,
          slot_duration_minutes: 60,
        });
      }
    }

    let emailVerificationLink: string | null = null;
    try {
      emailVerificationLink = await adminAuth.generateEmailVerificationLink(email);
    } catch {
      emailVerificationLink = null;
    }

    const auditRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
    await auditRef.set({
      id: auditRef.id,
      actor_id: createdUid,
      actor_role: safeRole,
      action: `auth.registered.${safeRole}`,
      entity_type: "profile",
      entity_id: createdUid,
      new_data: { email, role: safeRole, status: accountStatus },
      created_at: now,
    });

    return NextResponse.json({
      ok: true,
      message:
        safeRole === "teacher"
          ? "Teacher application created and submitted for administrator credential verification."
          : "Student account created! Verify your email address before signing in.",
      userId: createdUid,
      role: safeRole,
      status: accountStatus,
      needsEmailConfirmation: true,
      emailVerificationLink,
    });
  } catch (err) {
    if (createdUid) {
      await adminAuth.deleteUser(createdUid).catch(() => undefined);
    }
    const message = err instanceof Error ? err.message : "Failed to register account";
    const statusCode = message.includes("Admin accounts cannot be publicly self-registered") ? 403 : 400;
    return NextResponse.json({ error: message }, { status: statusCode });
  }
}
