import React, { useState } from "react";
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Link, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { GoogleAuthProvider, signInWithEmailAndPassword, signInWithPopup } from "firebase/auth";
import { AlertTriangle, Lock, Mail } from "lucide-react-native";
import { firebaseAuth, isFirebaseConfigured, webApiBaseUrl } from "@/lib/firebase";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { BrandHeader, Card, PrimaryButton } from "@/components/MentoraUI";
import { LegalHelpModal } from "@/components/LegalHelpModal";

WebBrowser.maybeCompleteAuthSession();

export default function MobileLoginScreen() {
  const { colors } = useMentoraTheme();
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [legalTab, setLegalTab] = useState<number | null>(null);

  const handleLogin = async () => {
    if (!isFirebaseConfigured) {
      setError("Set EXPO_PUBLIC_FIREBASE_* values for mentora-883e8 in mobile/.env");
      return;
    }
    const rawIdentifier = identifier.trim();
    if (!rawIdentifier || !password) {
      setError("Enter your email or username and password.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      let loginEmail = rawIdentifier.toLowerCase();
      if (rawIdentifier.startsWith("@") || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawIdentifier)) {
        const res = await fetch(`${webApiBaseUrl}/api/auth/resolve-identifier`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: rawIdentifier }),
        });
        const data = (await res.json().catch(() => null)) as {
          email?: string;
          error?: string;
        } | null;
        if (!res.ok || !data?.email) {
          throw new Error(
            data?.error || `Could not resolve username. Check web API at ${webApiBaseUrl}.`
          );
        }
        loginEmail = data.email;
      }

      await signInWithEmailAndPassword(firebaseAuth, loginEmail, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid credentials");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleOAuth = async () => {
    if (!isFirebaseConfigured) {
      setError("Set EXPO_PUBLIC_FIREBASE_* values for mentora-883e8 in mobile/.env");
      return;
    }
    if (Platform.OS === "web") {
      setLoading(true);
      setError(null);
      try {
        await signInWithPopup(firebaseAuth, new GoogleAuthProvider());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Google sign-in failed");
      } finally {
        setLoading(false);
      }
      return;
    }
    setError("Use your email or username and password in the native app, or open Google Sign-In on Web.");
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.container}>
      <BrandHeader subtitle="Smart Student-Teacher Booking Platform" />

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <Image
          source={require("../../../assets/images/hero-learning.jpg")}
          style={{ width: "100%", height: 150 }}
          resizeMode="cover"
        />
        <View style={{ padding: 14 }}>
          <Text style={{ color: colors.text, fontWeight: "800", fontSize: 15 }}>
            Learn Better. Connect Smarter. Grow Together.
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>
            Verified educators, live classes, and real-time sync.
          </Text>
        </View>
      </Card>

      {!isFirebaseConfigured && (
        <Card style={{ backgroundColor: `${colors.warning}22`, borderColor: colors.warning }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <AlertTriangle color={colors.warning} size={18} />
            <Text style={{ flex: 1, fontSize: 12, color: colors.text }}>
              Copy mobile/.env.example to mobile/.env and add your mentora-883e8 Firebase Web App credentials.
            </Text>
          </View>
        </Card>
      )}

      <Card>
        <Text style={[styles.title, { color: colors.text }]}>Sign In</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          Student, Teacher, and Admin roles automatically load their native workspace.
        </Text>

        {error && (
          <View style={[styles.errBox, { backgroundColor: `${colors.error}20` }]}>
            <Text style={{ color: colors.error, fontSize: 12, fontWeight: "600" }}>{error}</Text>
          </View>
        )}

        <View style={[styles.field, { borderColor: colors.border }]}>
          <Mail color={colors.textMuted} size={18} />
          <TextInput
            value={identifier}
            onChangeText={setIdentifier}
            placeholder="Email or username"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, { color: colors.text }]}
          />
        </View>

        <View style={[styles.field, { borderColor: colors.border }]}>
          <Lock color={colors.textMuted} size={18} />
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            style={[styles.input, { color: colors.text }]}
          />
        </View>

        <PrimaryButton title="Sign In" onPress={handleLogin} loading={loading} />
        <View style={{ height: 10 }} />
        <PrimaryButton title="Continue with Google" onPress={handleGoogleOAuth} variant="outline" />

        <View style={styles.linksRow}>
          <Link href="/(auth)/register" asChild>
            <Pressable>
              <Text style={{ color: colors.secondary, fontWeight: "700", fontSize: 13 }}>Create Account</Text>
            </Pressable>
          </Link>
          <Link href="/(auth)/forgot-password" asChild>
            <Pressable>
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>Forgot Password?</Text>
            </Pressable>
          </Link>
        </View>

        <View style={[styles.linksRow, { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border }]}>
          <Pressable onPress={() => router.push("/(auth)/onboarding")}>
            <Text style={{ color: colors.secondary, fontSize: 12, fontWeight: "700" }}>Tour</Text>
          </Pressable>
          <Pressable onPress={() => setLegalTab(0)}>
            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: "600" }}>Help Centre</Text>
          </Pressable>
          <Pressable onPress={() => setLegalTab(1)}>
            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: "600" }}>Privacy</Text>
          </Pressable>
          <Pressable onPress={() => setLegalTab(2)}>
            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: "600" }}>Terms</Text>
          </Pressable>
          <Pressable onPress={() => setLegalTab(3)}>
            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: "600" }}>Cancel Policy</Text>
          </Pressable>
        </View>
      </Card>

      <LegalHelpModal visible={legalTab !== null} initialTab={legalTab ?? 0} onClose={() => setLegalTab(null)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 18 },
  title: { fontSize: 22, fontWeight: "800", marginBottom: 4 },
  sub: { fontSize: 13, marginBottom: 16 },
  errBox: { borderRadius: 10, padding: 10, marginBottom: 12 },
  field: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 48,
    marginBottom: 12,
    gap: 8,
  },
  input: { flex: 1, fontSize: 14 },
  linksRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 16 },
});
