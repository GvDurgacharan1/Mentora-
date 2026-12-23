import { NextResponse } from "next/server";
import { normalizeUsername, synthesizeTeacherUsernameEmail, validateUsername } from "@/lib/auth/validation";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";

export async function POST(request: Request) {
  let body: { identifier?: unknown } | null = null;
  try {
    body = (await request.json()) as { identifier?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const rawIdentifier = typeof body?.identifier === "string" ? body.identifier.trim() : "";
  if (!rawIdentifier) {
    return NextResponse.json({ error: "Please enter your email or username." }, { status: 400 });
  }

  if (!rawIdentifier.startsWith("@") && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawIdentifier)) {
    return NextResponse.json({
      ok: true,
      email: rawIdentifier.toLowerCase(),
      isUsername: false,
    });
  }

  const username = normalizeUsername(rawIdentifier);
  const usernameErr = validateUsername(username);
  if (usernameErr) {
    return NextResponse.json({ error: usernameErr }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json(
      { error: "Username login is unavailable because Firebase Admin SDK is not configured." },
      { status: 503 }
    );
  }

  try {
    const snap = await db
      .collection(COLLECTIONS.PROFILES)
      .where("username", "==", username)
      .limit(1)
      .get();

    if (snap.empty) {
      return NextResponse.json({ error: "No account found for that username." }, { status: 404 });
    }

    const data = snap.docs[0].data() as { email?: string };
    const email = (data.email || synthesizeTeacherUsernameEmail(username)).trim().toLowerCase();
    return NextResponse.json({ ok: true, email, isUsername: true, username });
  } catch (err) {
    console.error("[auth/resolve-identifier] lookup failed:", err);
    return NextResponse.json({ error: "Could not resolve username login." }, { status: 500 });
  }
}
