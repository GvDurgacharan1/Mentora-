import { NextResponse } from "next/server";
import type { DocumentReference } from "firebase-admin/firestore";
import { requireActiveAdmin } from "@/lib/auth/adminApi";
import {
  normalizeUsername,
  synthesizeTeacherUsernameEmail,
  validateAdminTeacherCreation,
} from "@/lib/auth/validation";
import { COLLECTIONS } from "@/lib/firebase/collections";

function slugifySubject(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export async function GET(request: Request) {
  const gate = await requireActiveAdmin(request);
  if (!gate.ok) return gate.response;
  const { db } = gate;

  try {
    const [teacherSnap, profileSnap] = await Promise.all([
      db.collection(COLLECTIONS.TEACHER_PROFILES).orderBy("created_at", "desc").get(),
      db.collection(COLLECTIONS.PROFILES).where("role", "==", "teacher").get(),
    ]);

    const profileMap = new Map<string, Record<string, unknown>>();
    for (const doc of profileSnap.docs) {
      profileMap.set(doc.id, doc.data());
    }

    const teachers = teacherSnap.docs.map((doc) => {
      const tp = doc.data();
      const profile = profileMap.get(doc.id) || {};
      return {
        id: doc.id,
        uid: doc.id,
        full_name: String(profile.full_name || "Educator"),
        username: (profile.username as string | null | undefined) ?? null,
        email: String(profile.email || ""),
        status: String(profile.status || "active"),
        verification_status: String(tp.verification_status || "pending"),
        hourly_rate: Number(tp.hourly_rate ?? 0),
        primary_qualification: String(tp.primary_qualification || tp.headline || ""),
        headline: String(tp.headline || ""),
        teaching_mode: String(tp.teaching_mode || "online"),
        languages: Array.isArray(tp.languages) ? tp.languages : ["English"],
        bio: String(tp.bio || ""),
        rating_avg: Number(tp.rating_avg ?? 0),
        total_reviews: Number(tp.review_count ?? tp.total_reviews ?? 0),
        created_at: String(tp.created_at || profile.created_at || ""),
      };
    });

    return NextResponse.json({ ok: true, teachers });
  } catch (err) {
    console.error("[admin/teachers] GET failed:", err);
    return NextResponse.json({ error: "Could not load teachers." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const gate = await requireActiveAdmin(request);
  if (!gate.ok) return gate.response;
  const { db, adminAuth, adminProfile } = gate;

  if (!adminAuth) {
    return NextResponse.json(
      { error: "Firebase Admin Auth is not configured in web/.env.local." },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const fullName = String(body.fullName ?? body.full_name ?? "").trim();
  const normalizedUsername = normalizeUsername(String(body.username ?? ""));
  const cleanEmail = String(body.email ?? "").trim().toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  const phone = typeof body.phone === "string" && body.phone.trim() ? body.phone.trim() : null;
  const qualification = String(
    body.qualification ?? body.primary_qualification ?? "Certified Educator"
  ).trim();
  const headline = String(body.headline || `${qualification} · Mentora Teacher`).trim();
  const bio = String(
    body.bio || `${fullName || "Educator"} is an approved Mentora teacher available for 1-on-1 sessions.`
  ).trim();

  const hourlyRateRaw = body.hourlyRate ?? body.hourly_rate ?? 35;
  const hourlyRate = Number(hourlyRateRaw);
  const yearsExpRaw = body.yearsExperience ?? body.years_experience ?? 3;
  const yearsExperience = Number(yearsExpRaw);

  const teachingModeRaw = String(body.teachingMode ?? body.teaching_mode ?? "online").trim();
  const teachingMode = (["online", "in_person", "hybrid"].includes(teachingModeRaw)
    ? teachingModeRaw
    : "online") as "online" | "in_person" | "hybrid";

  const languages = Array.isArray(body.languages)
    ? body.languages.map((item) => String(item).trim()).filter(Boolean)
    : typeof body.languages === "string"
      ? body.languages
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      : ["English"];

  const subjects = Array.isArray(body.subjects)
    ? body.subjects.map((item) => String(item).trim()).filter(Boolean)
    : typeof body.subjects === "string"
      ? body.subjects
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      : [];

  const autoApprove = body.autoApprove === undefined ? true : Boolean(body.autoApprove);
  const timezone = String(body.timezone || "UTC").trim() || "UTC";

  const validationError = validateAdminTeacherCreation({
    fullName,
    username: normalizedUsername || undefined,
    email: cleanEmail || undefined,
    password,
    phone: phone ?? undefined,
    qualification,
    headline,
    bio,
    hourlyRate,
    yearsExperience,
    teachingMode,
    languages,
    subjects,
    autoApprove,
  });

  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  const authEmail = cleanEmail || synthesizeTeacherUsernameEmail(normalizedUsername);

  if (normalizedUsername) {
    const existingUsername = await db
      .collection(COLLECTIONS.PROFILES)
      .where("username", "==", normalizedUsername)
      .limit(1)
      .get();
    if (!existingUsername.empty) {
      return NextResponse.json(
        { error: `Username "@${normalizedUsername}" is already in use.` },
        { status: 409 }
      );
    }
  }

  const existingProfileByEmail = await db
    .collection(COLLECTIONS.PROFILES)
    .where("email", "==", authEmail)
    .limit(1)
    .get();
  if (!existingProfileByEmail.empty) {
    return NextResponse.json(
      { error: cleanEmail ? "An account with this email already exists." : `Username "@${normalizedUsername}" conflicts with an existing account.` },
      { status: 409 }
    );
  }

  if (typeof adminAuth.getUserByEmail === "function") {
    try {
      const existingAuth = await adminAuth.getUserByEmail(authEmail);
      if (existingAuth) {
        return NextResponse.json(
          { error: cleanEmail ? "An account with this email already exists." : `Username "@${normalizedUsername}" conflicts with an existing auth account.` },
          { status: 409 }
        );
      }
    } catch (lookupErr: unknown) {
      const code =
        typeof lookupErr === "object" && lookupErr && "code" in lookupErr
          ? String((lookupErr as { code?: unknown }).code)
          : "";
      if (code && code !== "auth/user-not-found") {
        console.error("[admin/teachers] getUserByEmail lookup error:", lookupErr);
        return NextResponse.json({ error: "Could not verify teacher credentials uniqueness." }, { status: 500 });
      }
    }
  }

  let createdUid: string | null = null;
  try {
    const userRecord = await adminAuth.createUser({
      email: authEmail,
      password,
      displayName: fullName,
      emailVerified: true,
    });
    createdUid = userRecord.uid;

    const accountStatus = autoApprove ? "active" : "pending_verification";
    const verificationStatus = autoApprove ? "approved" : "pending";
    await adminAuth.setCustomUserClaims(createdUid, {
      role: "teacher",
      status: accountStatus,
    });

    const now = new Date().toISOString();
    const cleanLanguages = languages.length > 0 ? languages : ["English"];

    const writes: Array<{ ref: DocumentReference; data: Record<string, unknown> }> = [
      {
        ref: db.collection(COLLECTIONS.PROFILES).doc(createdUid),
        data: {
          id: createdUid,
          email: authEmail,
          username: normalizedUsername || null,
          full_name: fullName,
          avatar_url: null,
          phone,
          role: "teacher",
          status: accountStatus,
          timezone,
          preferred_theme: "system",
          bio,
          mfa_enabled: false,
          created_at: now,
          updated_at: now,
        },
      },
      {
        ref: db.collection(COLLECTIONS.TEACHER_PROFILES).doc(createdUid),
        data: {
          id: createdUid,
          user_id: createdUid,
          headline,
          primary_qualification: qualification,
          qualification_details: qualification,
          bio,
          hourly_rate: hourlyRate,
          currency: "INR",
          years_experience: yearsExperience,
          teaching_mode: teachingMode,
          languages: cleanLanguages,
          availability_summary: "Mon-Fri 09:00-17:00 UTC",
          verification_status: verificationStatus,
          verification_notes: autoApprove
            ? `Provisioned and approved by admin (${adminProfile.email}).`
            : `Provisioned by admin (${adminProfile.email}); awaiting verification.`,
          rejection_reason: null,
          profile_completed: true,
          verified_by: autoApprove ? adminProfile.id : null,
          verified_at: autoApprove ? now : null,
          is_featured: false,
          is_available: autoApprove,
          rating_avg: 0,
          review_count: 0,
          total_students: 0,
          total_sessions: 0,
          commission_rate: 15,
          payout_account_json: {},
          created_at: now,
          updated_at: now,
        },
      },
    ];

    for (const day of [1, 2, 3, 4, 5]) {
      const slotId = `${createdUid}_d${day}`;
      writes.push({
        ref: db.collection(COLLECTIONS.AVAILABILITY).doc(slotId),
        data: {
          id: slotId,
          teacher_id: createdUid,
          day_of_week: day,
          specific_date: null,
          start_time: "09:00:00",
          end_time: "17:00:00",
          timezone,
          is_recurring: true,
          is_blocked: false,
          slot_duration_minutes: 60,
        },
      });
    }

    if (subjects.length > 0) {
      const subjectsSnap = await db.collection(COLLECTIONS.SUBJECTS).get();
      const subjectById = new Map<string, string>();
      const subjectByName = new Map<string, string>();
      for (const sDoc of subjectsSnap.docs) {
        const sData = sDoc.data();
        subjectById.set(sDoc.id, sDoc.id);
        if (typeof sData.name === "string") {
          subjectByName.set(sData.name.trim().toLowerCase(), sDoc.id);
        }
      }

      const seenSubjects = new Set<string>();
      for (const rawSub of subjects) {
        const resolvedId =
          subjectById.get(rawSub) ||
          subjectByName.get(rawSub.toLowerCase()) ||
          slugifySubject(rawSub);
        if (!resolvedId || seenSubjects.has(resolvedId)) continue;
        seenSubjects.add(resolvedId);
        const linkId = `${createdUid}_${resolvedId}`;
        writes.push({
          ref: db.collection(COLLECTIONS.TEACHER_SUBJECTS).doc(linkId),
          data: {
            id: linkId,
            teacher_id: createdUid,
            subject_id: resolvedId,
            hourly_rate: hourlyRate,
            proficiency_level: "all_levels",
            description: qualification,
            is_active: true,
            created_at: now,
          },
        });
      }
    }

    const notifRef = db.collection(COLLECTIONS.NOTIFICATIONS).doc();
    writes.push({
      ref: notifRef,
      data: {
        id: notifRef.id,
        user_id: createdUid,
        title: "Teacher Portal Created",
        body: autoApprove
          ? "Your MENTORA teacher portal has been created and activated by an administrator."
          : "Your MENTORA teacher portal has been created by an administrator and is pending review.",
        type: "system",
        action_url: "/teacher/dashboard",
        is_read: false,
        created_at: now,
      },
    });

    const auditRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
    writes.push({
      ref: auditRef,
      data: {
        id: auditRef.id,
        actor_id: adminProfile.id,
        action: "teacher_portal_created",
        target_type: "teacher_profile",
        target_id: createdUid,
        metadata: {
          username: normalizedUsername || null,
          email: authEmail,
          generated_email: !cleanEmail,
          auto_approve: autoApprove,
        },
        created_at: now,
      },
    });

    if (typeof db.batch === "function") {
      const batch = db.batch();
      for (const item of writes) {
        batch.set(item.ref, item.data);
      }
      await batch.commit();
    } else {
      await Promise.all(writes.map((item) => item.ref.set(item.data)));
    }

    return NextResponse.json(
      {
        ok: true,
        teacher: {
          id: createdUid,
          uid: createdUid,
          full_name: fullName,
          username: normalizedUsername || null,
          email: authEmail,
          generated_email: !cleanEmail,
          status: accountStatus,
          verification_status: verificationStatus,
          hourly_rate: hourlyRate,
          primary_qualification: qualification,
          headline,
          teaching_mode: teachingMode,
          languages: cleanLanguages,
          bio,
          created_at: now,
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    if (createdUid) {
      await adminAuth.deleteUser(createdUid).catch(() => {});
    }
    const code =
      typeof err === "object" && err && "code" in err ? String((err as { code?: unknown }).code) : "";
    if (code === "auth/email-already-exists") {
      return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
    }
    console.error("[admin/teachers] POST failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create teacher portal." },
      { status: 500 }
    );
  }
}
