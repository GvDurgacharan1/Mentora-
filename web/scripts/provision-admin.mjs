/**
 * MENTORA Secure Admin Provisioning Script (Firebase Admin SDK -> mentora-883e8)
 * Usage:
 *   node scripts/provision-admin.mjs --email admin@mentora.edu --name "Chief Academic Admin" --password "StrongPassword!2026"
 * Requires FIREBASE_CLIENT_EMAIL & FIREBASE_PRIVATE_KEY in c:\Mentora\web\.env.local (or Firebase Emulator env vars).
 */

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { cert, deleteApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

function loadEnv() {
  const envPath = resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const k = trimmed.slice(0, idx).trim();
    let v = trimmed.slice(idx + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : null;
}

function initFirebaseAdmin() {
  if (getApps().length > 0) return getApps()[0];
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    "mentora-883e8";
  const usingEmulator = Boolean(
    process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST
  );

  if (usingEmulator) {
    return initializeApp({ projectId });
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (!clientEmail || !privateKey || privateKey.includes("YOUR_PRIVATE_KEY")) {
    throw new Error(
      "Missing FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY in web/.env.local (or set Firebase Emulator env vars)."
    );
  }

  return initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, "\n"),
    }),
  });
}

async function main() {
  loadEnv();
  const email = getArg("--email");
  const password = getArg("--password");
  const fullName = getArg("--name") || "MENTORA Administrator";

  if (!email || !password || password.length < 8) {
    throw new Error("Provide --email <email> and --password <min 8 chars>.");
  }

  const app = initFirebaseAdmin();
  const auth = getAuth(app);
  const db = getFirestore(app);

  let user;
  try {
    user = await auth.getUserByEmail(email);
    await auth.updateUser(user.uid, {
      password,
      displayName: fullName,
      emailVerified: true,
      disabled: false,
    });
  } catch {
    user = await auth.createUser({
      email,
      password,
      displayName: fullName,
      emailVerified: true,
      disabled: false,
    });
  }

  await auth.setCustomUserClaims(user.uid, { role: "admin", status: "active" });

  const now = new Date().toISOString();
  await db.collection("profiles").doc(user.uid).set(
    {
      id: user.uid,
      email: email.toLowerCase(),
      full_name: fullName,
      avatar_url: null,
      phone: null,
      role: "admin",
      status: "active",
      timezone: "UTC",
      preferred_theme: "light",
      bio: "Platform Administrator",
      mfa_enabled: false,
      created_at: now,
      updated_at: now,
    },
    { merge: true }
  );

  const auditRef = db.collection("audit_logs").doc();
  await auditRef.set({
    id: auditRef.id,
    actor_id: user.uid,
    actor_role: "system",
    action: "admin.provisioned",
    entity_type: "profile",
    entity_id: user.uid,
    new_data: { email: email.toLowerCase() },
    created_at: now,
  });

  console.log(`Provisioned Firebase admin account for ${email} (uid: ${user.uid}).`);
  await deleteApp(app);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
