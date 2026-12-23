import React, { useState } from "react";
import { Alert, Pressable, StyleSheet, Text } from "react-native";
import { FileText } from "lucide-react-native";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { downloadAndSharePdf } from "@/lib/pdfExport";

export type PdfExportType = "revenue" | "bookings" | "teachers" | "students" | "users" | "audit" | "teacher-earnings" | "student-summary";

const TITLES: Record<PdfExportType, string> = {
  revenue: "Revenue & Payments Report",
  bookings: "Bookings Report",
  teachers: "Teachers Directory Report",
  students: "Students Engagement Report",
  users: "Users Report",
  audit: "Audit Trail Report",
  "teacher-earnings": "Teacher Earnings Statement",
  "student-summary": "Student Learning Summary",
};

export function PdfExportButton({ type, label = "Export PDF" }: { type: PdfExportType; label?: string }) {
  const { user } = useAuth();
  const { colors } = useMentoraTheme();
  const [busy, setBusy] = useState(false);

  const exportPdf = async () => {
    if (busy) return;
    setBusy(true);
    const date = new Date().toISOString().slice(0, 10);
    const filename = `mentora-${type}-${date}.pdf`;
    const url = type === "teacher-earnings"
      ? "/api/teacher/earnings/export?format=pdf"
      : type === "student-summary"
      ? "/api/student/reports/export?format=pdf"
      : `/api/admin/reports/export?type=${encodeURIComponent(type)}&format=pdf`;
    try {
      await downloadAndSharePdf(user, url, filename, TITLES[type]);
    } catch (error) {
      Alert.alert("PDF export failed", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={busy}
      onPress={() => void exportPdf()}
      style={({ pressed }) => [styles.button, { backgroundColor: colors.surface, borderColor: colors.border, opacity: busy ? 0.6 : pressed ? 0.75 : 1 }]}
    >
      <FileText size={15} color={colors.secondary} />
      <Text style={{ color: colors.secondary, fontSize: 12, fontWeight: "800" }}>{busy ? "Preparing…" : label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 38, alignSelf: "flex-start", borderWidth: 1, borderRadius: 11, paddingHorizontal: 11, paddingVertical: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
});
