import React, { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { sendPasswordResetEmail } from "firebase/auth";
import { firebaseAuth, isFirebaseConfigured } from "@/lib/firebase";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, PrimaryButton } from "@/components/MentoraUI";

export default function ForgotPasswordScreen() {
  const { colors } = useMentoraTheme();
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const sendReset = async () => {
    if (!isFirebaseConfigured) {
      setErr("Configure Firebase credentials in mobile/.env first.");
      return;
    }
    setLoading(true);
    setErr(null);
    setMsg(null);
    try {
      await sendPasswordResetEmail(firebaseAuth, email.trim());
      setMsg("Firebase password recovery email sent! Check your inbox.");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not send reset link");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, padding: 20 }}>
      <Card>
        <Text style={[styles.title, { color: colors.text }]}>Forgot Password</Text>
        <Text style={{ color: colors.textMuted, fontSize: 13, marginBottom: 14 }}>
          Enter your email to receive a Firebase password reset link.
        </Text>
        {err && <Text style={{ color: colors.error, fontSize: 12, marginBottom: 8 }}>{err}</Text>}
        {msg && <Text style={{ color: colors.success, fontSize: 13, marginBottom: 8 }}>{msg}</Text>}
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="Email address"
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          style={[styles.input, { color: colors.text, borderColor: colors.border }]}
        />
        <PrimaryButton title="Send Reset Email" onPress={sendReset} loading={loading} />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: "800", marginBottom: 4 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, height: 46, fontSize: 14, marginBottom: 12 },
});
