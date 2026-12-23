import React, { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CheckCircle } from "lucide-react-native";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { BrandHeader, Card, PrimaryButton } from "@/components/MentoraUI";

export const ONBOARDING_STORAGE_KEY = "@mentora_onboarding_done_v1";

const SLIDES = [
  {
    step: "Step 1 of 4",
    title: "Welcome to MENTORA",
    subtitle: "Discover admin-verified teachers across STEM, Languages, Computing, and Test Prep.",
    points: ["Verified qualifications", "Transparent hourly rates", "Consistent Web & Android sync"],
  },
  {
    step: "Step 2 of 4",
    title: "Conflict-Free Booking & Payments",
    subtitle: "Pick open timezone-aware slots and check out via Razorpay UPI or Stripe.",
    points: ["Atomic slot locks prevent double booking", "Clear tiered cancellation refunds", "Instant digital receipts"],
  },
  {
    step: "Step 3 of 4",
    title: "Live Classes & Real-Time Chat",
    subtitle: "Enter booking-scoped classrooms, message your teacher with files, and submit assignments.",
    points: ["Protected video classrooms", "Push notifications via Expo & FCM", "Shared learning materials"],
  },
  {
    step: "Step 4 of 4",
    title: "Track Progress & MENTORA AI",
    subtitle: "Create custom weekly study plans, practice revision prompts, and track completed goals.",
    points: ["Optional study assistant", "Grounded teacher matching", "Private encrypted profile"],
  },
];

export default function MobileOnboardingScreen() {
  const { colors } = useMentoraTheme();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const current = SLIDES[step];

  const finishOnboarding = async () => {
    await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, "1").catch(() => {});
    router.replace("/(auth)/login");
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.container}>
      <View style={styles.topRow}>
        <BrandHeader subtitle="Smart Tutoring Platform" />
        <Pressable onPress={finishOnboarding}>
          <Text style={{ color: colors.secondary, fontWeight: "800", fontSize: 14 }}>Skip</Text>
        </Pressable>
      </View>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <Image
          source={require("../../../assets/images/hero-learning.jpg")}
          style={{ width: "100%", height: 190 }}
          resizeMode="cover"
        />
        <View style={{ padding: 18, gap: 10 }}>
          <Text style={{ color: colors.secondary, fontWeight: "800", fontSize: 12 }}>{current.step}</Text>
          <Text style={{ color: colors.text, fontSize: 22, fontWeight: "800" }}>{current.title}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 14, lineHeight: 20 }}>{current.subtitle}</Text>
          <View style={{ gap: 8, marginTop: 6 }}>
            {current.points.map((pt) => (
              <View key={pt} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <CheckCircle size={16} color={colors.success} />
                <Text style={{ color: colors.text, fontSize: 13, fontWeight: "600" }}>{pt}</Text>
              </View>
            ))}
          </View>
        </View>
      </Card>

      <View style={styles.dots}>
        {SLIDES.map((_, idx) => (
          <View
            key={idx}
            style={{
              height: 8,
              width: idx === step ? 24 : 8,
              borderRadius: 99,
              backgroundColor: idx === step ? colors.secondary : colors.border,
            }}
          />
        ))}
      </View>

      <View style={{ flexDirection: "row", gap: 10 }}>
        {step > 0 && (
          <View style={{ flex: 1 }}>
            <PrimaryButton title="Back" onPress={() => setStep((s) => Math.max(0, s - 1))} variant="outline" />
          </View>
        )}
        <View style={{ flex: 2 }}>
          <PrimaryButton
            title={step < SLIDES.length - 1 ? "Next" : "Get Started"}
            onPress={() => {
              if (step < SLIDES.length - 1) setStep((s) => s + 1);
              else finishOnboarding();
            }}
          />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 18, flexGrow: 1, justifyContent: "space-between" },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6 },
});
