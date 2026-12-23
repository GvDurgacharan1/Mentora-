import React, { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Search, ShieldCheck, X } from "lucide-react-native";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, PrimaryButton } from "./MentoraUI";

const FAQS = [
  {
    q: "How does MENTORA prevent double booking?",
    a: "Every appointment acquires a server-side UTC booking lock (booking_locks) inside a Cloud Firestore transaction so overlapping slots cannot be booked twice.",
  },
  {
    q: "What happens if Razorpay or Stripe payment fails?",
    a: "Your booking reservation remains safe so you can immediately retry with UPI, Cards, NetBanking, or Stripe without re-entering details.",
  },
  {
    q: "What is MENTORA's Cancellation Policy?",
    a: "24+ hours notice: 100% refund • 2–24 hours notice: 50% refund • Under 2 hours: 0% refund • Educator/Admin cancellation: 100% refund.",
  },
  {
    q: "Why is a new teacher account Pending Verification?",
    a: "Every educator's submitted qualifications and verification documents are reviewed by an administrator before public discovery is enabled.",
  },
  {
    q: "Who can enter a live class?",
    a: "Only the assigned student, educator, or administrator receives classroom access. Cancelled bookings automatically revoke classroom access.",
  },
];

export function LegalHelpModal({
  visible,
  initialTab = 0,
  onClose,
}: {
  visible: boolean;
  initialTab?: number;
  onClose: () => void;
}) {
  const { colors } = useMentoraTheme();
  const [tab, setTab] = useState(initialTab);
  const [search, setSearch] = useState("");

  React.useEffect(() => {
    if (visible) setTab(initialTab);
  }, [visible, initialTab]);

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return FAQS;
    return FAQS.filter((f) => f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q));
  }, [search]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: "800" }}>Help Centre &amp; Policies</Text>
          <Pressable onPress={onClose} style={{ padding: 6 }}>
            <X color={colors.text} size={20} />
          </Pressable>
        </View>

        <View style={styles.tabRow}>
          {[
            { id: 0, label: "Help Centre" },
            { id: 1, label: "Privacy" },
            { id: 2, label: "Terms" },
            { id: 3, label: "Cancel" },
          ].map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[
                styles.tabBtn,
                {
                  borderColor: tab === t.id ? colors.secondary : colors.border,
                  backgroundColor: tab === t.id ? `${colors.secondary}20` : "transparent",
                },
              ]}
            >
              <Text style={{ color: tab === t.id ? colors.secondary : colors.text, fontSize: 12, fontWeight: "700" }}>
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <ScrollView contentContainerStyle={styles.scroll}>
          {tab === 0 && (
            <>
              <View style={[styles.searchBox, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                <Search size={16} color={colors.textMuted} />
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Search Help Centre..."
                  placeholderTextColor={colors.textMuted}
                  style={{ flex: 1, color: colors.text, fontSize: 14 }}
                />
              </View>
              {filteredFaqs.map((item) => (
                <Card key={item.q}>
                  <Text style={{ color: colors.text, fontWeight: "800", fontSize: 14 }}>{item.q}</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 6, lineHeight: 19 }}>{item.a}</Text>
                </Card>
              ))}
            </>
          )}

          {tab === 1 && (
            <Card>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <ShieldCheck size={18} color={colors.secondary} />
                <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16 }}>Privacy Policy</Text>
              </View>
              <Text style={{ color: colors.textMuted, fontSize: 13, lineHeight: 20 }}>
                MENTORA collects only essential academic, scheduling, and support details on Google Firebase (mentora-883e8).
                Teacher credential documents remain private in Firebase Storage (`teacher-documents`) accessible only to the educator and authorized administrators.
                Raw payment card details are never stored on MENTORA servers. Contact privacy@mentora.edu for data requests.
              </Text>
            </Card>
          )}

          {tab === 2 && (
            <Card>
              <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16, marginBottom: 8 }}>Terms &amp; Conditions</Text>
              <Text style={{ color: colors.textMuted, fontSize: 13, lineHeight: 20 }}>
                Students and educators register separately; educators require admin approval before public listing and paid bookings.
                Administrator accounts are strictly provisioned. MENTORA AI offers supplementary educational assistance and never replaces verified instructor feedback.
                Misconduct or bypassing platform security triggers account suspension.
              </Text>
            </Card>
          )}

          {tab === 3 && (
            <Card>
              <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16, marginBottom: 8 }}>Cancellation Policy</Text>
              <Text style={{ color: colors.success, fontWeight: "700", fontSize: 13, marginBottom: 6 }}>
                • 24+ hours before session start: 100% Refund
              </Text>
              <Text style={{ color: colors.warning, fontWeight: "700", fontSize: 13, marginBottom: 6 }}>
                • 2 to 24 hours before session start: 50% Refund
              </Text>
              <Text style={{ color: colors.error, fontWeight: "700", fontSize: 13, marginBottom: 6 }}>
                • Under 2 hours notice: 0% Refund
              </Text>
              <Text style={{ color: colors.secondary, fontWeight: "700", fontSize: 13 }}>
                • Educator / Admin cancellation: 100% Refund anytime
              </Text>
            </Card>
          )}

          <PrimaryButton title="Done" onPress={onClose} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 16, borderBottomWidth: 1 },
  tabRow: { flexDirection: "row", gap: 6, paddingHorizontal: 16, paddingTop: 12 },
  tabBtn: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  scroll: { padding: 16, gap: 12 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, height: 44 },
});
