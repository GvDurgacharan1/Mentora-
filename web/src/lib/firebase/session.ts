import { cache } from "react";
import { cookies } from "next/headers";
import { getAdminAuth, getAdminDb, getAdminStorage, SESSION_COOKIE_NAME } from "./admin";
import { COLLECTIONS } from "./collections";
import type { Profile } from "@/types/database";

export interface VerifiedSessionContext {
  configured: boolean;
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
  profile: Profile | null;
}

const dedupePerRequest =
  typeof cache === "function"
    ? cache
    : <T extends () => Promise<VerifiedSessionContext>>(fn: T) => fn;

async function resolveSessionContext(bearerToken: string | null): Promise<VerifiedSessionContext> {
  const adminAuth = getAdminAuth();
  const adminDb = getAdminDb();

  if (!adminAuth || !adminDb) {
    return {
      configured: false,
      uid: null,
      email: null,
      emailVerified: false,
      profile: null,
    };
  }

  let decoded: { uid: string; email?: string; email_verified?: boolean } | null = null;

  if (bearerToken) {
    try {
      decoded = await adminAuth.verifyIdToken(bearerToken, false);
    } catch {
      decoded = null;
    }
  }

  if (!decoded) {
    try {
      const cookieStore = await cookies();
      const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
      if (sessionCookie) {
        decoded = await adminAuth.verifySessionCookie(sessionCookie, false);
      }
    } catch {
      decoded = null;
    }
  }

  if (!decoded?.uid) {
    return {
      configured: true,
      uid: null,
      email: null,
      emailVerified: false,
      profile: null,
    };
  }

  const snap = await adminDb.collection(COLLECTIONS.PROFILES).doc(decoded.uid).get();
  const profile = snap.exists ? ({ id: snap.id, ...snap.data() } as Profile) : null;

  return {
    configured: true,
    uid: decoded.uid,
    email: decoded.email ?? profile?.email ?? null,
    emailVerified: Boolean(decoded.email_verified),
    profile,
  };
}

const getCachedCookieSession = dedupePerRequest(() => resolveSessionContext(null));

/**
 * Verifies the user either via Bearer ID token (mobile/Android/API clients)
 * or via HttpOnly Firebase session cookie (Next.js SSR / browser clients).
 * Cookie-based SSR calls are deduplicated across layout + page in the same request.
 */
export async function getVerifiedServerSession(request?: Request): Promise<VerifiedSessionContext> {
  const authHeader = request?.headers.get("authorization") || request?.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const idToken = authHeader.slice(7).trim();
    if (idToken) {
      return resolveSessionContext(idToken);
    }
  }

  return getCachedCookieSession();
}

/**
 * Generates a short-lived signed download URL from Firebase Storage via Admin SDK,
 * or resolves to null when running against local emulator / without storage bucket.
 */
export async function createPrivateStorageSignedUrl(
  objectPath: string | null | undefined,
  expiresInSeconds = 900
): Promise<string | null> {
  if (!objectPath) return null;
  if (objectPath.startsWith("http://") || objectPath.startsWith("https://")) {
    return objectPath;
  }

  const storage = getAdminStorage();
  if (!storage) return null;

  try {
    const bucket = storage.bucket();
    const file = bucket.file(objectPath);
    const [exists] = await file.exists();
    if (!exists) return null;

    if (process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
      const encoded = encodeURIComponent(objectPath);
      return `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/${bucket.name}/o/${encoded}?alt=media`;
    }

    const [url] = await file.getSignedUrl({
      action: "read",
      expires: Date.now() + expiresInSeconds * 1000,
    });
    return url;
  } catch {
    return null;
  }
}

export { decodeSessionCookieHint } from "./sessionHint";
