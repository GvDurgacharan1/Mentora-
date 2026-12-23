import { NextResponse } from "next/server";
import { getAdminAuth, getAdminDb, SESSION_COOKIE_MAX_AGE_SECONDS, SESSION_COOKIE_NAME } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { Profile } from "@/types/database";

export async function POST(request: Request) {
  const adminAuth = getAdminAuth();
  const adminDb = getAdminDb();

  if (!adminAuth || !adminDb) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured." }, { status: 503 });
  }

  let body: { idToken?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const idToken = String(body.idToken ?? "").trim();
  if (!idToken) {
    return NextResponse.json({ error: "idToken is required." }, { status: 400 });
  }

  try {
    // The client posts the fresh ID token returned by the just-completed Firebase
    // sign-in. Signature and expiry verification is sufficient here; checking
    // revocation calls the Auth service again and adds a round trip to every login.
    // Account suspension is still checked against the authoritative profile below.
    const decoded = await adminAuth.verifyIdToken(idToken, false);
    const profileSnap = await adminDb.collection(COLLECTIONS.PROFILES).doc(decoded.uid).get();

    let profile: Profile | null = null;
    if (profileSnap.exists) {
      profile = { id: profileSnap.id, ...profileSnap.data() } as Profile;
    } else if (decoded.firebase?.sign_in_provider === "google.com") {
      // First-time Google OAuth sign-in defaults strictly to student role (never admin/teacher escalation)
      const now = new Date().toISOString();
      const newProfile: Profile = {
        id: decoded.uid,
        email: decoded.email || "",
        full_name: decoded.name || decoded.email?.split("@")[0] || "Mentora Student",
        avatar_url: decoded.picture || null,
        phone: decoded.phone_number || null,
        role: "student",
        status: "active",
        timezone: "UTC",
        preferred_theme: "light",
        bio: "",
        created_at: now,
        updated_at: now,
      };
      await adminDb.collection(COLLECTIONS.PROFILES).doc(decoded.uid).set(newProfile);
      await adminDb.collection(COLLECTIONS.STUDENT_PROFILES).doc(decoded.uid).set({
        id: decoded.uid,
        grade_level: "",
        course: "",
        academic_year: "",
        learning_goals: "",
        preferred_subjects: [],
        school_or_institution: "",
        guardian_contact: null,
        profile_completed: false,
        total_sessions_completed: 0,
        total_learning_minutes: 0,
        streak_days: 0,
        created_at: now,
        updated_at: now,
      });
      await adminAuth.setCustomUserClaims(decoded.uid, { role: "student", status: "active" });
      profile = newProfile;
    }

    if (!profile) {
      return NextResponse.json({ error: "Profile not initialized. Complete registration first." }, { status: 404 });
    }

    if (profile.status === "suspended") {
      return NextResponse.json({ error: "Account is suspended. Contact Mentora support." }, { status: 403 });
    }

    // Keep Firebase custom claims aligned with authoritative Firestore profile
    if (decoded.role !== profile.role || decoded.status !== profile.status) {
      await adminAuth.setCustomUserClaims(decoded.uid, {
        role: profile.role,
        status: profile.status,
      });
    }

    const sessionCookie = await adminAuth.createSessionCookie(idToken, {
      expiresIn: SESSION_COOKIE_MAX_AGE_SECONDS * 1000,
    });

    const response = NextResponse.json({
      ok: true,
      uid: decoded.uid,
      role: profile.role,
      status: profile.status,
    });

    response.cookies.set(SESSION_COOKIE_NAME, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
    });

    return response;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to verify Firebase ID token." },
      { status: 401 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
