import React, { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { BookOpen, Sparkles } from "lucide-react-native";
import { callMentoraApi } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, PrimaryButton } from "@/components/MentoraUI";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
}

const QUICK_PROMPTS = [
  { title: "Plan a lesson", intent: "lesson_plan", prompt: "Create a 45-minute lesson plan. Ask me for the subject and learner level if missing." },
  { title: "Build a quiz", intent: "practice_questions", prompt: "Create a short quiz for my next class. Ask for the subject and learner level if missing." },
  { title: "Draft feedback", intent: "student_feedback", prompt: "Help me write clear, encouraging, actionable feedback for a learner." },
  { title: "Prepare my class", intent: "class_prep", prompt: "Help me prepare for my next tutoring session with a checklist and warm-up activity." },
];

export default function TeacherAiScreen() {
  const { profile, user } = useAuth();
  const { colors } = useMentoraTheme();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  const loadMessages = useCallback(async () => {
    if (!profile) return;
    setLoadError("");
    try {
      const response = await callMentoraApi<{ messages?: ChatMessage[]; error?: string }>("/api/ai/chat", {}, user);
      if (!response.ok) throw new Error(response.data.error || "Could not load the teaching assistant.");
      setMessages((response.data.messages || []).slice(-24));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load the teaching assistant.");
    }
  }, [profile, user]);

  useEffect(() => {
    // The loader updates state after its asynchronous API request completes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMessages();
  }, [loadMessages]);

  const sendMessage = async (prompt?: string, intent = "general") => {
    if (!profile) return;
    const content = (prompt ?? draft).trim();
    if (!content || loading) return;
    setLoading(true);
    setLoadError("");
    try {
      const response = await callMentoraApi<{ messages?: ChatMessage[]; error?: string }>("/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ message: content, intent }),
      }, user);
      if (!response.ok) throw new Error(response.data.error || "MENTORA AI could not answer. Please try again.");
      setMessages((current) => [...current, ...(response.data.messages || [])].slice(-24));
      if (!prompt) setDraft("");
    } catch (error) {
      Alert.alert("Teaching Assistant", error instanceof Error ? error.message : "Could not send your message.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={[styles.icon, { backgroundColor: `${colors.purple}20` }]}><BookOpen size={22} color={colors.purple} /></View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontSize: 20, fontWeight: "900" }}>AI Teaching Assistant</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>Private lesson planning and teaching support</Text>
        </View>
      </View>

      <Card style={{ backgroundColor: `${colors.secondary}12` }}>
        <Text style={{ color: colors.text, fontSize: 12, lineHeight: 18 }}>
          Create lesson outlines, practice questions, class preparation checklists, and feedback drafts. Review all AI suggestions before sharing them with students. Do not include private student information.
        </Text>
      </Card>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
        {QUICK_PROMPTS.map((item) => (
          <Pressable key={item.title} onPress={() => void sendMessage(item.prompt, item.intent)} disabled={loading} style={[styles.quickAction, { borderColor: colors.border, backgroundColor: colors.surfaceVariant, opacity: loading ? 0.6 : 1 }]}>
            <Sparkles size={13} color={colors.purple} />
            <Text style={{ color: colors.text, fontSize: 11, fontWeight: "800" }}>{item.title}</Text>
          </Pressable>
        ))}
      </View>

      {loadError ? <Text style={{ color: colors.error, fontSize: 12 }}>{loadError}</Text> : null}
      {messages.length === 0 && !loadError ? (
        <Card>
          <Text style={{ color: colors.textMuted, fontSize: 13, lineHeight: 19 }}>
            Ask for a lesson plan, a quiz, an explanation, class preparation ideas, or a feedback draft. Add the subject and learner level for better results.
          </Text>
        </Card>
      ) : null}
      {messages.map((message) => (
        <Card key={message.id} style={{ borderColor: message.role === "user" ? `${colors.secondary}55` : colors.border }}>
          <Text style={{ color: message.role === "user" ? colors.secondary : colors.purple, fontSize: 10, fontWeight: "900", marginBottom: 5 }}>
            {message.role === "user" ? "YOU" : "MENTORA AI · TEACHING SUPPORT"}
          </Text>
          <Text style={{ color: colors.text, fontSize: 13, lineHeight: 19 }}>{message.content}</Text>
        </Card>
      ))}

      <Card>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="What are you teaching today?"
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={1200}
          style={[styles.input, { borderColor: colors.border, color: colors.text }]}
        />
        <PrimaryButton title="Ask Teaching Assistant" onPress={() => void sendMessage()} loading={loading} />
      </Card>
      <Text style={{ color: colors.textMuted, fontSize: 10, lineHeight: 15 }}>
        Generated content can be inaccurate. Check facts, difficulty, and course requirements before using it.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  quickAction: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7 },
  input: { minHeight: 82, borderWidth: 1, borderRadius: 12, padding: 11, textAlignVertical: "top", marginBottom: 10, fontSize: 13 },
});
