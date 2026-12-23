import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { onAuthStateChanged, signOut as firebaseSignOut, type User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import {
  callMentoraApi,
  COLLECTIONS,
  firebaseAuth,
  firestoreDb,
  isFirebaseConfigured,
} from "@/lib/firebase";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export type UserRole = "student" | "teacher" | "admin";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  phone: string | null;
  role: UserRole;
  status: string;
  timezone: string;
  bio: string;
}

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  configured: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  loading: true,
  configured: isFirebaseConfigured,
  refreshProfile: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (uid: string) => {
    try {
      const snap = await getDoc(doc(firestoreDb, COLLECTIONS.PROFILES, uid));
      setProfile(snap.exists() ? ({ id: snap.id, ...snap.data() } as Profile) : null);
    } catch {
      setProfile(null);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user?.uid) {
      await fetchProfile(user.uid);
    }
  }, [user?.uid, fetchProfile]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(firebaseAuth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser?.uid) {
        await fetchProfile(nextUser.uid);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [fetchProfile]);

  useEffect(() => {
    if (!isFirebaseConfigured || !profile?.id) return;

    (async () => {
      try {
        const perm = await Notifications.requestPermissionsAsync();
        if (perm.status === "granted") {
          const projectId = Constants.expoConfig?.extra?.eas?.projectId;
          const tokenData = projectId
            ? await Notifications.getExpoPushTokenAsync({ projectId })
            : await Notifications.getExpoPushTokenAsync().catch(() => null);
          if (tokenData?.data) {
            await callMentoraApi("/api/notifications/push-token", {
              method: "POST",
              body: JSON.stringify({
                platform: Platform.OS === "ios" ? "ios" : "expo",
                token: tokenData.data,
                deviceName: `${Platform.OS}-expo-go`,
              }),
            });
          }
        }
      } catch {
        // Non-blocking on emulators
      }
    })();

    let active = true;
    let hasBaseline = false;
    const seenIds = new Set<string>();
    const refreshNotifications = async () => {
      const response = await callMentoraApi<{
        items?: Array<{
          id: string;
          title?: string;
          body?: string;
          type?: string;
          action_url?: string;
          is_read?: boolean;
          created_at?: string;
        }>;
      }>("/api/notifications", {}, user).catch(() => null);
      if (!active || !response?.ok) return;

      for (const row of response.data.items || []) {
        if (seenIds.has(row.id)) continue;
        seenIds.add(row.id);

        const ageMs = Date.now() - Date.parse(row.created_at || "");
        if (hasBaseline && !row.is_read && Number.isFinite(ageMs) && ageMs >= 0 && ageMs < 60_000) {
          void Notifications.scheduleNotificationAsync({
            content: {
              title: row.title || "MENTORA Update",
              body: row.body || "",
              data: { type: row.type, actionUrl: row.action_url },
            },
            trigger: null,
          }).catch(() => {});
        }
      }
      hasBaseline = true;
    };

    void refreshNotifications();
    const refreshTimer = setInterval(() => void refreshNotifications(), 20_000);

    return () => {
      active = false;
      clearInterval(refreshTimer);
    };
  }, [profile?.id, user]);

  const signOut = async () => {
    await firebaseSignOut(firebaseAuth);
    setUser(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        configured: isFirebaseConfigured,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
