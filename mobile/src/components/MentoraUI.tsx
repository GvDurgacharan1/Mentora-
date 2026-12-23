import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { GraduationCap } from "lucide-react-native";
import { useMentoraTheme } from "@/constants/mentoraTheme";

export function BrandHeader({ subtitle }: { subtitle?: string }) {
  const { colors } = useMentoraTheme();
  return (
    <View style={styles.brandRow}>
      <View style={[styles.logoBox, { backgroundColor: colors.primary }]}>
        <GraduationCap color="#FFFFFF" size={22} />
      </View>
      <View>
        <Text style={[styles.brandTitle, { color: colors.text }]}>MENTORA</Text>
        <Text style={[styles.brandSub, { color: colors.textMuted }]}>
          {subtitle || "Learn Better. Connect Smarter."}
        </Text>
      </View>
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { colors } = useMentoraTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function StatusPill({ status }: { status?: string | null }) {
  const { colors } = useMentoraTheme();
  const safeStatus = typeof status === "string" && status.trim() ? status.trim() : "unknown";
  const s = safeStatus.toLowerCase();
  let bg = `${colors.secondary}22`;
  let fg = colors.secondary;
  if (["approved", "confirmed", "active", "paid", "completed", "resolved", "present"].includes(s)) {
    bg = `${colors.success}22`;
    fg = colors.success;
  } else if (["pending", "pending_verification", "under_review", "scheduled", "rescheduled", "open"].includes(s)) {
    bg = `${colors.warning}24`;
    fg = colors.warning;
  } else if (["rejected", "cancelled", "suspended", "failed", "absent", "no_show"].includes(s)) {
    bg = `${colors.error}22`;
    fg = colors.error;
  }
  const label =
    s === "rescheduled" ? "reschedule requested" : s === "no_show" ? "no-show" : safeStatus.replace(/_/g, " ");
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text style={[styles.pillText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function PrimaryButton({
  title,
  onPress,
  loading,
  disabled,
  variant = "primary",
  style,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "outline" | "danger" | "success";
  style?: ViewStyle;
}) {
  const { colors } = useMentoraTheme();
  const bg =
    variant === "outline"
      ? "transparent"
      : variant === "danger"
      ? colors.error
      : variant === "success"
      ? colors.success
      : colors.secondary;
  const fg = variant === "outline" ? colors.secondary : "#FFFFFF";

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.btn,
        {
          backgroundColor: bg,
          borderColor: variant === "outline" ? colors.border : "transparent",
          borderWidth: variant === "outline" ? 1 : 0,
          opacity: disabled || loading ? 0.55 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <Text style={[styles.btnText, { color: fg }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function EmptyBox({ title, subtitle }: { title: string; subtitle: string }) {
  const { colors } = useMentoraTheme();
  return (
    <Card style={{ alignItems: "center", paddingVertical: 26 }}>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.emptySub, { color: colors.textMuted }]}>{subtitle}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoBox: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  brandTitle: { fontSize: 18, fontWeight: "800", letterSpacing: 0.3 },
  brandSub: { fontSize: 11, fontWeight: "500" },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 8,
    elevation: 2,
  },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "flex-start" },
  pillText: { fontSize: 11, fontWeight: "700", textTransform: "capitalize" },
  btn: {
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { fontSize: 14, fontWeight: "700" },
  emptyTitle: { fontSize: 15, fontWeight: "700", marginBottom: 4 },
  emptySub: { fontSize: 13, textAlign: "center", maxWidth: 280 },
});
