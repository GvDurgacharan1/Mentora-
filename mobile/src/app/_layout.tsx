import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Slot, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { MentoraThemeProvider, useMentoraTheme } from "@/constants/mentoraTheme";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { NetworkOfflineBanner } from "@/components/NetworkOfflineBanner";
import { ONBOARDING_STORAGE_KEY } from "./(auth)/onboarding";

SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { user, profile, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const { colors } = useMentoraTheme();
  const [checkedOnboarding, setCheckedOnboarding] = useState(false);
  const [onboardingDone, setOnboardingDone] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem(ONBOARDING_STORAGE_KEY)
      .then((val) => setOnboardingDone(val === "1"))
      .catch(() => setOnboardingDone(true))
      .finally(() => setCheckedOnboarding(true));
  }, []);

  useEffect(() => {
    if (!loading && checkedOnboarding) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [loading, checkedOnboarding]);

  useEffect(() => {
    if (loading || !checkedOnboarding) return;
    const inAuthGroup = segments[0] === "(auth)";
    const authSub = (segments as string[])[1];

    if (!user || !profile) {
      if (!inAuthGroup) {
        router.replace(onboardingDone ? "/(auth)/login" : "/(auth)/onboarding");
      }
      return;
    }

    if (profile.status === "suspended") {
      if (authSub !== "account-suspended") {
        router.replace("/(auth)/account-suspended");
      }
      return;
    }

    const expectedGroup =
      profile.role === "admin"
        ? "(admin)"
        : profile.role === "teacher"
        ? "(teacher)"
        : "(student)";

    if (segments[0] !== expectedGroup) {
      router.replace(`/${expectedGroup}` as never);
    }
  }, [loading, checkedOnboarding, onboardingDone, user, profile, segments, router]);

  if (loading || !checkedOnboarding) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.background }}>
        <ActivityIndicator size="large" color={colors.secondary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <NetworkOfflineBanner />
      <Slot />
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <MentoraThemeProvider>
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      </MentoraThemeProvider>
    </SafeAreaProvider>
  );
}
