import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Card } from "@/components/MentoraUI";
import { PdfExportButton } from "@/components/PdfExportButton";
import { useMentoraTheme } from "@/constants/mentoraTheme";

export default function TeacherEarningsRoute() {
  const { colors } = useMentoraTheme();

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <View>
        <Text style={[styles.title, { color: colors.text }]}>Earnings &amp; Payouts</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>Download your payment ledger as a PDF statement.</Text>
      </View>
      <Card>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Teacher earnings statement</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted, marginBottom: 14 }]}>Includes payment amounts, platform fees, teacher net, receipt numbers, and payment status.</Text>
        <PdfExportButton type="teacher-earnings" />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  title: { fontSize: 23, fontWeight: "900" },
  subtitle: { fontSize: 12, lineHeight: 18, marginTop: 4 },
  cardTitle: { fontSize: 16, fontWeight: "800", marginBottom: 6 },
});
