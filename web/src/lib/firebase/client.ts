"use client";

import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type User } from "firebase/auth";
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";
import { connectStorageEmulator, getStorage } from "firebase/storage";
import { getPublicFirebaseConfig } from "@/lib/env.client";
import type { AccountStatus, UserRole } from "@/types/database";

let cachedApp: FirebaseApp | null = null;
let emulatorsConnected = false;

export function getFirebaseClientApp(): FirebaseApp | null {
  if (cachedApp) return cachedApp;
  const existing = getApps();
  if (existing.length > 0) {
    cachedApp = existing[0];
    return cachedApp;
  }

  const cfg = getPublicFirebaseConfig();
  if (!cfg.isClientConfigured) {
    return null;
  }

  cachedApp = initializeApp({
    apiKey: cfg.apiKey || "demo-mentora-key",
    authDomain: cfg.authDomain,
    projectId: cfg.projectId,
    storageBucket: cfg.storageBucket,
    messagingSenderId: cfg.messagingSenderId,
    appId: cfg.appId,
  });
  return cachedApp;
}

export function getFirebaseAuth() {
  const app = getFirebaseClientApp();
  if (!app) return null;
  const auth = getAuth(app);
  if (process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "true" && !emulatorsConnected) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  }
  return auth;
}

let cachedDb: ReturnType<typeof getFirestore> | null = null;

export function getFirebaseDb() {
  if (cachedDb) return cachedDb;
  const app = getFirebaseClientApp();
  if (!app) return null;

  let db: ReturnType<typeof getFirestore>;
  if (typeof window !== "undefined") {
    try {
      db = initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      });
    } catch {
      db = getFirestore(app);
    }
  } else {
    db = getFirestore(app);
  }

  if (process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "true" && !emulatorsConnected) {
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }
  cachedDb = db;
  return cachedDb;
}

export function getFirebaseStorage() {
  const app = getFirebaseClientApp();
  if (!app) return null;
  const storage = getStorage(app);
  if (process.env.NEXT_PUBLIC_FIREBASE_EMULATOR === "true" && !emulatorsConnected) {
    connectStorageEmulator(storage, "127.0.0.1", 9199);
    emulatorsConnected = true;
  }
  return storage;
}

export interface SyncedFirebaseSession {
  uid: string;
  role: UserRole;
  status: AccountStatus;
}

/**
 * Sends Firebase ID token to Next.js API to mint an HttpOnly session cookie for SSR & middleware.
 */
export async function syncFirebaseSessionCookie(
  user: User | null
): Promise<SyncedFirebaseSession | null> {
  if (!user) {
    await fetch("/api/auth/session", { method: "DELETE" });
    return null;
  }
  // Sign-in already minted a fresh ID token. Avoid an extra forced token refresh
  // before the server session exchange.
  const idToken = await user.getIdToken();
  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  const payload = (await res.json().catch(() => null)) as {
    uid?: unknown;
    role?: unknown;
    status?: unknown;
    error?: unknown;
  } | null;
  if (!res.ok) {
    const message = typeof payload?.error === "string"
      ? payload.error
      : "Failed to create a secure Firebase session.";
    throw new Error(message);
  }
  if (
    typeof payload?.uid !== "string" ||
    !["student", "teacher", "admin"].includes(String(payload.role)) ||
    typeof payload.status !== "string"
  ) {
    throw new Error("The server returned an incomplete Firebase session.");
  }
  return {
    uid: payload.uid,
    role: payload.role as UserRole,
    status: payload.status as AccountStatus,
  };
}
