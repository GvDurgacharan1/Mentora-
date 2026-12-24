import React, { useCallback, useEffect, useState } from "react";
import { AppState, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { WifiOff } from "lucide-react-native";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { webApiBaseUrl } from "@/lib/firebase";

export function NetworkOfflineBanner() {
  const { colors } = useMentoraTheme();
  const [offline, setOffline] = useState(false);
  const [checking, setChecking] = useState(false);

  const probeNetwork = useCallback(async () => {
    if (Platform.OS === "web") {
      setOffline(typeof navigator !== "undefined" && !navigator.onLine);
      setChecking(false);
      return;
    }
    setChecking(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
      const response = await fetch(`${webApiBaseUrl}/api/health`, {
        cache: "no-store",
        signal: controller.signal,
      });
      setOffline(!response.ok);
    } catch {
      setOffline(true);
    } finally {
      clearTimeout(timeout);
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") {
      const syncBrowserStatus = () => setOffline(!navigator.onLine);
      syncBrowserStatus();
      window.addEventListener("online", syncBrowserStatus);
      window.addEventListener("offline", syncBrowserStatus);
      return () => {
        window.removeEventListener("online", syncBrowserStatus);
        window.removeEventListener("offline", syncBrowserStatus);
      };
    }
    const initialCheck = setTimeout(() => void probeNetwork(), 0);
    const timer = setInterval(probeNetwork, 20000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") probeNetwork();
    });
    return () => {
      clearTimeout(initialCheck);
      clearInterval(timer);
      sub.remove();
    };
  }, [probeNetwork]);

  if (!offline) return null;

  return (
    <View style={[styles.banner, { backgroundColor: colors.error }]}>
      <WifiOff size={18} color="#FFFFFF" />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Internet Disconnected</Text>
        <Text style={styles.sub}>Real-time chat, bookings &amp; checkout paused until online.</Text>
      </View>
      <Pressable onPress={probeNetwork} style={styles.retryBtn}>
        <Text style={[styles.retryText, { color: colors.error }]}>{checking ? "..." : "Retry"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, paddingTop: 42 },
  title: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  sub: { color: "#FEE2E2", fontSize: 11 },
  retryBtn: { backgroundColor: "#FFFFFF", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10 },
  retryText: { fontWeight: "800", fontSize: 12 },
});
