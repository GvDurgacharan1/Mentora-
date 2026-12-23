import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import * as FirebaseAuthModule from "firebase/auth";
import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  where,
  type Firestore,
} from "firebase/firestore";
import { getDownloadURL, getStorage, ref, uploadBytes } from "firebase/storage";
import { Platform } from "react-native";

const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? "";
const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || "mentora-883e8";
const authDomain = process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`;
const storageBucket =
  process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`;
const messagingSenderId = process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "";
const appId = process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? "";

function resolveWebApiBaseUrl() {
  const configured = process.env.EXPO_PUBLIC_WEB_API_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");

  const hostUri = __DEV__ && Constants.expoConfig?.hostUri;
  if (hostUri) {
    const { hostname } = new URL(`http://${hostUri}`);
    return `http://${hostname}:3000`;
  }
  return Platform.OS === "android" ? "http://10.0.2.2:3000" : "http://localhost:3000";
}

export const webApiBaseUrl = resolveWebApiBaseUrl();

export const isFirebaseConfigured =
  apiKey.length > 10 &&
  !apiKey.includes("YOUR_FIREBASE_WEB_API_KEY") &&
  appId.length > 8 &&
  !appId.includes("YOUR_FIREBASE_APP_ID");

export const COLLECTIONS = {
  PROFILES: "profiles",
  STUDENT_PROFILES: "student_profiles",
  TEACHER_PROFILES: "teacher_profiles",
  TEACHER_QUALIFICATIONS: "teacher_qualifications",
  SUBJECTS: "subjects",
  TEACHER_SUBJECTS: "teacher_subjects",
  AVAILABILITY: "availability",
  BOOKINGS: "bookings",
  PAYMENTS: "payments",
  REFUNDS: "refunds",
  PAYOUTS: "payouts",
  CONVERSATIONS: "conversations",
  CONVERSATION_PARTICIPANTS: "conversation_participants",
  MESSAGES: "messages",
  CLASSES: "classes",
  ATTENDANCE: "attendance",
  LEARNING_MATERIALS: "learning_materials",
  ASSIGNMENTS: "assignments",
  ASSIGNMENT_SUBMISSIONS: "assignment_submissions",
  REVIEWS: "reviews",
  FAVORITES: "favorites",
  NOTIFICATIONS: "notifications",
  COMPLAINTS: "complaints",
  SUBSCRIPTIONS: "subscriptions",
  SUBSCRIPTION_PLANS: "subscription_plans",
  ANNOUNCEMENTS: "announcements",
  AUDIT_LOGS: "audit_logs",
  PUSH_TOKENS: "push_tokens",
  AI_CHAT_MESSAGES: "ai_chat_messages",
  AI_STUDY_PLANS: "ai_study_plans",
  AI_LEARNING_OBJECTIVES: "ai_learning_objectives",
} as const;

let cachedApp: FirebaseApp | null = null;
function ensureApp(): FirebaseApp {
  if (cachedApp) return cachedApp;
  if (getApps().length > 0) {
    cachedApp = getApp();
    return cachedApp;
  }
  cachedApp = initializeApp({
    apiKey: isFirebaseConfigured ? apiKey : "demo-mentora-firebase-key",
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId: isFirebaseConfigured ? appId : "1:000000000000:web:mentora883e8",
  });
  return cachedApp;
}

export const firebaseApp = ensureApp();

let cachedAuth: FirebaseAuthModule.Auth;
const authAny = FirebaseAuthModule as Record<string, unknown>;
if (
  Platform.OS !== "web" &&
  typeof authAny.initializeAuth === "function" &&
  typeof authAny.getReactNativePersistence === "function"
) {
  try {
    const getPersistence = authAny.getReactNativePersistence as (s: unknown) => FirebaseAuthModule.Persistence;
    cachedAuth = FirebaseAuthModule.initializeAuth(firebaseApp, {
      persistence: getPersistence(AsyncStorage),
    });
  } catch {
    cachedAuth = FirebaseAuthModule.getAuth(firebaseApp);
  }
} else {
  cachedAuth = FirebaseAuthModule.getAuth(firebaseApp);
}

export const firebaseAuth = cachedAuth;

let cachedDb: Firestore;
if (Platform.OS === "web" && typeof window !== "undefined") {
  try {
    cachedDb = initializeFirestore(firebaseApp, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
  } catch {
    cachedDb = getFirestore(firebaseApp);
  }
} else {
  cachedDb = getFirestore(firebaseApp);
}

export const firestoreDb = cachedDb;
export const firebaseStorage = getStorage(firebaseApp);

/**
 * Calls the Next.js transactional server API authenticated with the user's Firebase ID Token.
 */
export async function callMentoraApi<T = Record<string, unknown>>(
  path: string,
  options: RequestInit = {},
  authUser?: FirebaseAuthModule.User | null
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  let activeUser = authUser ?? firebaseAuth.currentUser;
  if (!activeUser) {
    // Firebase restores persisted sign-in asynchronously on native. Wait for
    // that first state before sending protected requests without a token.
    await firebaseAuth.authStateReady().catch(() => undefined);
    activeUser = authUser ?? firebaseAuth.currentUser;
  }
  let token = activeUser ? await activeUser.getIdToken() : null;
  const send = (idToken: string | null) => {
    const headers = new Headers(options.headers);
    if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    if (idToken) headers.set("Authorization", `Bearer ${idToken}`);
    else headers.delete("Authorization");
    return fetch(`${webApiBaseUrl}${path}`, { ...options, headers });
  };

  let res = await send(token);
  // Mobile screens can resume with a stale cached token. Refresh once before
  // presenting an authentication error to the user.
  if (res.status === 401 && activeUser) {
    const freshToken = await activeUser.getIdToken(true);
    if (freshToken !== token) {
      token = freshToken;
      res = await send(token);
    }
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  return { ok: res.ok, status: res.status, data };
}

export async function fetchDocsMap<T extends { id: string }>(
  collectionName: string,
  ids: Array<string | null | undefined>
): Promise<Record<string, T>> {
  const unique = Array.from(new Set(ids.filter((x): x is string => Boolean(x))));
  const map: Record<string, T> = {};
  if (unique.length === 0) return map;

  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) {
    chunks.push(unique.slice(i, i + 30));
  }

  try {
    const snaps = await Promise.all(
      chunks.map((chunk) =>
        chunk.length === 1
          ? getDoc(doc(firestoreDb, collectionName, chunk[0])).then((snap) =>
              snap.exists() ? [snap] : []
            )
          : getDocs(
              query(collection(firestoreDb, collectionName), where(documentId(), "in", chunk))
            ).then((qs) => qs.docs)
      )
    );
    for (const docs of snaps) {
      for (const snap of docs) {
        map[snap.id] = { id: snap.id, ...snap.data() } as T;
      }
    }
    return map;
  } catch {
    await Promise.all(
      unique.map(async (id) => {
        const snap = await getDoc(doc(firestoreDb, collectionName, id)).catch(() => null);
        if (snap?.exists()) map[id] = { id: snap.id, ...snap.data() } as T;
      })
    );
    return map;
  }
}

export async function fetchCollectionFiltered<T extends { id: string }>(
  collectionName: string,
  field?: string,
  value?: unknown
): Promise<T[]> {
  const refCol = collection(firestoreDb, collectionName);
  const q = field && value !== undefined ? query(refCol, where(field, "==", value)) : refCol;
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
}

export async function uploadBlobToStorage(
  storagePath: string,
  uri: string,
  contentType = "application/octet-stream"
): Promise<string> {
  const resp = await fetch(uri);
  const blob = await resp.blob();
  const sRef = ref(firebaseStorage, storagePath);
  await uploadBytes(sRef, blob, { contentType });
  return storagePath;
}

export async function resolveStorageUrl(pathOrUrl: string | null | undefined): Promise<string | null> {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) return pathOrUrl;
  try {
    return await getDownloadURL(ref(firebaseStorage, pathOrUrl));
  } catch {
    return null;
  }
}
