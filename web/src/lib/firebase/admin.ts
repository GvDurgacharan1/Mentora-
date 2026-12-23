import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { getFirebaseConfig } from "@/lib/env";
export { SESSION_COOKIE_NAME } from "./sessionHint";

export const SESSION_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 5; // 5 days

let cachedAdminApp: App | null = null;

export function getFirebaseAdminApp(): App | null {
  if (cachedAdminApp) return cachedAdminApp;
  const existing = getApps();
  if (existing.length > 0) {
    cachedAdminApp = existing[0];
    return cachedAdminApp;
  }

  const cfg = getFirebaseConfig();
  if (!cfg.isAdminConfigured) {
    return null;
  }

  if (cfg.usingEmulator) {
    cachedAdminApp = initializeApp({
      projectId: cfg.projectId,
      storageBucket: cfg.storageBucket,
    });
    return cachedAdminApp;
  }

  cachedAdminApp = initializeApp({
    credential: cert({
      projectId: cfg.projectId,
      clientEmail: cfg.clientEmail,
      privateKey: cfg.privateKey.replace(/\\n/g, "\n"),
    }),
    storageBucket: cfg.storageBucket,
  });
  return cachedAdminApp;
}

export function getAdminAuth() {
  const app = getFirebaseAdminApp();
  return app ? getAuth(app) : null;
}

export function getAdminDb() {
  const app = getFirebaseAdminApp();
  return app ? getFirestore(app) : null;
}

export function getAdminStorage() {
  const app = getFirebaseAdminApp();
  return app ? getStorage(app) : null;
}
