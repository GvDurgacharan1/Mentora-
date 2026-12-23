import type { UserRole } from "@/types/database";

export const SESSION_COOKIE_NAME = "mentora_fb_session";

/**
 * Edge-runtime-safe JWT payload decoder for Next.js Middleware fast-path redirects.
 * Zero Node.js or firebase-admin dependencies. Cryptographic verification and Firestore
 * role checks execute strictly inside server API routes and SSR Server Components.
 */
export function decodeSessionCookieHint(rawCookie: string | undefined): {
  uid: string;
  role?: UserRole;
  exp?: number;
} | null {
  if (!rawCookie) return null;
  const parts = rawCookie.split(".");
  if (parts.length !== 3 || parts[2].length < 32) return null;
  try {
    const hdrB64 = parts[0].replace(/-/g, "+").replace(/_/g, "/");
    const hdrPad = hdrB64 + "=".repeat((4 - (hdrB64.length % 4)) % 4);
    const hdr = JSON.parse(atob(hdrPad)) as { alg?: string };
    if (!hdr.alg || hdr.alg.toLowerCase() === "none" || hdr.alg !== "RS256") {
      return null;
    }

    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    const parsed = JSON.parse(json) as {
      sub?: string;
      user_id?: string;
      role?: UserRole;
      exp?: number;
    };
    const uid = parsed.sub || parsed.user_id;
    if (!uid) return null;
    if (!parsed.exp || parsed.exp * 1000 < Date.now()) return null;
    return { uid, role: parsed.role, exp: parsed.exp };
  } catch {
    return null;
  }
}
