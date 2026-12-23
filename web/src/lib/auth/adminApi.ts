import { NextResponse } from "next/server";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb, getAdminStorage } from "@/lib/firebase/admin";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import type { Profile } from "@/types/database";

export async function requireActiveAdmin(request?: Request): Promise<
  | {
      ok: true;
      db: Firestore;
      adminAuth: Auth;
      storage: ReturnType<typeof getAdminStorage>;
      adminProfile: Profile;
    }
  | {
      ok: false;
      response: NextResponse;
    }
> {
  const adminDb = getAdminDb();
  const adminAuth = getAdminAuth();
  if (!adminDb || !adminAuth) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 }),
    };
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    };
  }

  const profile = session.profile;
  if (!profile || profile.role !== "admin" || profile.status !== "active") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden: active administrator role required" },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    db: adminDb,
    adminAuth,
    storage: getAdminStorage(),
    adminProfile: profile,
  };
}
