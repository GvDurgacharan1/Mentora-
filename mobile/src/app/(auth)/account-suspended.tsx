import React from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ShieldAlert } from "lucide-react-native";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { BrandHeader, Card, PrimaryButton } from "@/components/MentoraUI";

export default function AccountSuspendedMobileScreen() {
  const { colors } = useMentoraTheme();
  const { profile, signOut } = useAuth();
  const router = useRouter();

  const handleReturnLogin = async () => {
    await signOut();
    router.replace("/(auth)/login");
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.container}>
      <BrandHeader subtitle="Account Moderation Notice" />

      <Card>
        <View style={styles.center}>
          <View style={[styles.iconBox, { backgroundColor: `${colors.error}20` }]}>
            <ShieldAlert size={36} color={colors.error} />
          </View>
          <Text style={{ color: colors.text, fontSize: 22, fontWeight: "800", textAlign: "center" }}>
            Account Suspended
          </Text>
          {profile?.email ? (
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>{profile.email}</Text>
          ) : null}
          <Text style={{ color: colors.textMuted, fontSize: 14, textAlign: "center", lineHeight: 20 }}>
            Access to MENTORA bookings, messaging, classes, and payouts has been temporarily paused by Trust &amp; Safety administrators.
          </Text>
        </View>

        <View style={{ marginTop: 18, gap: 10 }}>
          <PrimaryButton
            title="Contact Support / Appeal"
            onPress={() => Linking.openURL("mailto:support@mentora.edu?subject=Account%20Suspension%20Review")}
          />
          <PrimaryButton title="Back to Sign In" onPress={handleReturnLogin} variant="outline" />
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 18, flexGrow: 1, justifyContent: "center" },
  center: { alignItems: "center", gap: 10 },
  iconBox: { width: 68, height: 68, borderRadius: 20, justifyContent: "center", alignItems: "center" },
});
