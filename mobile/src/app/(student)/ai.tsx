import React, { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import {
  callMentoraApi,
  COLLECTIONS,
  fetchCollectionFiltered,
  fetchDocsMap,
} from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, PrimaryButton, StatusPill } from "@/components/MentoraUI";

interface ChatRow {
  id: string;
  role: "user" | "assistant";
  content: string;
  is_saved: boolean;
}

interface PlanRow {
  id: string;
  subject: string;
  academic_level: string;
  learning_objective: string;
  target_date: string;
  hours_per_week: number;
  plan_items: Array<{ id: string; weekLabel: string; title: string; tasks: string[]; completed: boolean }>;
}

interface ObjRow {
  id: string;
  title: string;
  source: string;
  is_completed: boolean;
}

interface VerifiedTeacher {
  id: string;
  headline: string;
  primary_qualification: string;
  years_experience: number;
  hourly_rate: number;
  rating_avg: number;
  review_count: number;
  languages: string[];
  profiles?: { full_name: string } | null;
}

const PROMPTS = [
  "Explain eigenvalues intuitively with a step-by-step example.",
  "Generate 3 exam-style practice questions on calculus derivatives.",
  "Help me prepare 3 sharp questions to ask my teacher.",
];

export default function StudentAiScreen() {
  const { profile, user } = useAuth();
  const { colors } = useMentoraTheme();
  const [tab, setTab] = useState<"chat" | "match" | "plan" | "post">("chat");

  // Chat
  const [messages, setMessages] = useState<ChatRow[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Matchmaker
  const [matchSubj, setMatchSubj] = useState("");
  const [matchBudget, setMatchBudget] = useState("80");
  const [matchLang, setMatchLang] = useState("English");
  const [teachers, setTeachers] = useState<VerifiedTeacher[]>([]);

  // Study Plan
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [planSubject, setPlanSubject] = useState("Mathematics");
  const [planLevel, setPlanLevel] = useState("Undergraduate");
  const [planObjective, setPlanObjective] = useState("");
  const [planDate, setPlanDate] = useState("2026-12-30");
  const [planHours, setPlanHours] = useState("6");

  // Post-Class
  const [classes, setClasses] = useState<Array<{ id: string; title: string; session_summary: string }>>([]);
  const [objectives, setObjectives] = useState<ObjRow[]>([]);

  const loadAll = useCallback(async () => {
    if (!profile) return;
    setLoadError(null);
    const [chatResponse, planResponse, postResponse, tchs] = await Promise.all([
      callMentoraApi<{ messages?: ChatRow[] }>("/api/ai/chat", {}, user).catch(() => null),
      callMentoraApi<{ plans?: Array<PlanRow & { created_at?: string }> }>("/api/ai/study-plan", {}, user).catch(() => null),
      callMentoraApi<{
        classes?: Array<{ id: string; title: string; session_summary: string; scheduled_start?: string }>;
        objectives?: Array<ObjRow & { created_at?: string }>;
      }>("/api/ai/post-class", {}, user).catch(() => null),
      fetchCollectionFiltered<VerifiedTeacher>(COLLECTIONS.TEACHER_PROFILES, "verification_status", "approved").catch(() => []),
    ]);

    const tProfMap = await fetchDocsMap<{ id: string; full_name: string }>(COLLECTIONS.PROFILES, tchs.map((t) => t.id));

    if (chatResponse?.ok) setMessages((chatResponse.data.messages || []).slice(-40));
    else setLoadError(chatResponse?.data.error || "AI chat could not connect. Check your sign-in and try again.");
    setPlans(planResponse?.ok ? (planResponse.data.plans || []) : []);
    setTeachers(
      tchs
        .map((t) => ({ ...t, profiles: tProfMap[t.id] ?? null }))
        .sort((a, b) => Number(b.rating_avg || 0) - Number(a.rating_avg || 0))
    );
    setClasses(
      (postResponse?.data.classes || [])
        .sort((a, b) => ((a.scheduled_start || "") < (b.scheduled_start || "") ? 1 : -1))
        .slice(0, 5)
    );
    setObjectives(postResponse?.ok ? (postResponse.data.objectives || []) : []);
  }, [profile, user]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const sendMessage = async () => {
    if (!profile || !draft.trim()) return;
    setSending(true);
    const userText = draft.trim();
    try {
      const response = await callMentoraApi<{ messages?: ChatRow[] }>("/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ message: userText, intent: "general" }),
      }, user);
      if (!response.ok) throw new Error(response.data.error || "MENTORA AI could not answer. Please try again.");
      setMessages((current) => [...current, ...(response.data.messages || [])]);
      setDraft("");
    } catch (error) {
      Alert.alert("Chat Error", error instanceof Error ? error.message : "Failed to save AI reply");
    } finally {
      setSending(false);
    }
  };

  const toggleSaveMsg = async (m: ChatRow) => {
    const nextSaved = !m.is_saved;
    try {
      const response = await callMentoraApi<{ message?: ChatRow; error?: string }>("/api/ai/chat", {
        method: "PATCH",
        body: JSON.stringify({ messageId: m.id, isSaved: nextSaved }),
      }, user);
      if (!response.ok) throw new Error(response.data.error || "Could not update saved message.");
      setMessages((p) => p.map((x) => (x.id === m.id ? { ...x, is_saved: nextSaved } : x)));
    } catch (error) {
      Alert.alert("AI Chat Error", error instanceof Error ? error.message : "Could not update saved message.");
    }
  };

  const clearChat = async () => {
    if (!profile) return;
    try {
      const response = await callMentoraApi("/api/ai/chat", { method: "DELETE" }, user);
      if (!response.ok) throw new Error(response.data.error || "Could not clear this conversation.");
      setMessages((p) => p.filter((m) => m.is_saved));
    } catch (error) {
      Alert.alert("AI Chat Error", error instanceof Error ? error.message : "Could not clear this conversation.");
    }
  };

  const createPlan = async () => {
    if (!profile || !planObjective.trim()) return;
    const hrs = Number(planHours) || 6;
    try {
      const response = await callMentoraApi<{ plan?: PlanRow & { created_at?: string }; error?: string }>(
        "/api/ai/study-plan",
        {
          method: "POST",
          body: JSON.stringify({
            subject: planSubject,
            academicLevel: planLevel,
            learningObjective: planObjective.trim(),
            targetDate: planDate,
            hoursPerWeek: hrs,
          }),
        },
        user
      );
      if (!response.ok || !response.data.plan) throw new Error(response.data.error || "Could not create the study plan.");
      setPlans((current) => [response.data.plan!, ...current]);
      setPlanObjective("");
    } catch (error) {
      Alert.alert("Study Plan Error", error instanceof Error ? error.message : "Could not create the study plan.");
    }
  };

  const toggleMilestone = async (pl: PlanRow, msId: string) => {
    const milestone = pl.plan_items.find((item) => item.id === msId);
    if (!milestone) return;
    try {
      const response = await callMentoraApi<{ plan?: PlanRow; error?: string }>("/api/ai/study-plan", {
        method: "PATCH",
        body: JSON.stringify({ planId: pl.id, milestoneId: msId, completed: !milestone.completed }),
      }, user);
      if (!response.ok || !response.data.plan) throw new Error(response.data.error || "Could not update the milestone.");
      setPlans((current) => current.map((item) => item.id === pl.id ? response.data.plan! : item));
    } catch (error) {
      Alert.alert("Study Plan Error", error instanceof Error ? error.message : "Could not update the milestone.");
    }
  };

  const generatePostClass = async (cls: { id: string; title: string; session_summary: string }) => {
    if (!profile) return;
    try {
      const response = await callMentoraApi<{
        createdObjectives?: ObjRow[];
        aiSummary?: string;
        error?: string;
      }>("/api/ai/post-class", {
        method: "POST",
        body: JSON.stringify({ classId: cls.id }),
      }, user);
      if (!response.ok) throw new Error(response.data.error || "Could not create revision objectives.");
      setObjectives((current) => [...(response.data.createdObjectives || []), ...current]);
      Alert.alert("Revision Ready", response.data.aiSummary || "Revision objectives added from your session notes.");
    } catch (error) {
      Alert.alert("Revision Error", error instanceof Error ? error.message : "Could not create revision objectives.");
    }
  };

  const toggleObjective = async (obj: ObjRow) => {
    const nextVal = !obj.is_completed;
    try {
      const response = await callMentoraApi<{ objective?: ObjRow; error?: string }>("/api/ai/post-class", {
        method: "PATCH",
        body: JSON.stringify({ objectiveId: obj.id, isCompleted: nextVal }),
      }, user);
      if (!response.ok || !response.data.objective) throw new Error(response.data.error || "Could not update this objective.");
      setObjectives((current) => current.map((item) => item.id === obj.id ? response.data.objective! : item));
    } catch (error) {
      Alert.alert("Revision Error", error instanceof Error ? error.message : "Could not update this objective.");
    }
  };

  const filteredMatches = teachers.filter((t) => {
    const budget = Number(matchBudget) || 9999;
    const langs = t.languages?.join(" ").toLowerCase() || "english";
    const text = `${t.headline} ${t.primary_qualification}`.toLowerCase();
    return Number(t.hourly_rate) <= budget && (!matchLang.trim() || langs.includes(matchLang.toLowerCase())) && (!matchSubj.trim() || text.includes(matchSubj.toLowerCase()));
  });

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={{ color: colors.text, fontSize: 20, fontWeight: "800" }}>MENTORA AI Study Companion</Text>
      {loadError ? <Text style={{ color: colors.error, fontSize: 12 }}>{loadError}</Text> : null}
      <Card style={{ backgroundColor: `${colors.warning}14` }}>
        <Text style={{ color: colors.text, fontSize: 12, fontWeight: "700" }}>
          AI suggestions assist your self-study and are clearly separate from verified educator guidance. Optional feature — booking works fully without AI.
        </Text>
      </Card>

      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        {(
          [
            ["chat", "AI Chat"],
            ["match", "Smart Match"],
            ["plan", "Study Plan"],
            ["post", "Post-Class"],
          ] as const
        ).map(([k, label]) => (
          <Pressable
            key={k}
            onPress={() => setTab(k)}
            style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: tab === k ? colors.purple : colors.surfaceVariant }}
          >
            <Text style={{ color: tab === k ? "#FFFFFF" : colors.text, fontWeight: "800", fontSize: 12 }}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {tab === "chat" && (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {PROMPTS.map((pr) => (
              <Pressable key={pr} onPress={() => setDraft(pr)} style={{ padding: 8, borderRadius: 8, backgroundColor: colors.surfaceVariant }}>
                <Text style={{ color: colors.secondary, fontSize: 11, fontWeight: "700" }}>{pr}</Text>
              </Pressable>
            ))}
          </View>
          {messages.map((m) => (
            <Card key={m.id}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                <Text style={{ color: m.role === "user" ? colors.secondary : colors.purple, fontWeight: "800", fontSize: 11 }}>
                  {m.role === "user" ? "YOU" : "AI SUGGESTION"}
                </Text>
                {m.role === "assistant" && (
                  <Pressable onPress={() => toggleSaveMsg(m)}>
                    <Text style={{ color: m.is_saved ? colors.warning : colors.textMuted, fontSize: 11, fontWeight: "700" }}>
                      {m.is_saved ? "★ Saved" : "☆ Save"}
                    </Text>
                  </Pressable>
                )}
              </View>
              <Text style={{ color: colors.text, fontSize: 13 }}>{m.content}</Text>
            </Card>
          ))}
          <TextInput value={draft} onChangeText={setDraft} placeholder="Ask MENTORA AI..." placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <PrimaryButton title="Ask AI" onPress={sendMessage} loading={sending} style={{ flex: 1 }} />
            <PrimaryButton title="Clear" onPress={clearChat} variant="outline" />
          </View>
        </View>
      )}

      {tab === "match" && (
        <View style={{ gap: 10 }}>
          <Card>
            <TextInput value={matchSubj} onChangeText={setMatchSubj} placeholder="Subject or keyword..." placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={matchLang} onChangeText={setMatchLang} placeholder="Preferred language" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={matchBudget} onChangeText={setMatchBudget} keyboardType="numeric" placeholder="Max Budget (₹/hr)" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          </Card>
          {filteredMatches.map((t) => (
            <Card key={t.id}>
              <Text style={{ color: colors.text, fontWeight: "800", fontSize: 15 }}>{t.profiles?.full_name || "Verified Teacher"}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {t.primary_qualification || t.headline} • {Number(t.rating_avg).toFixed(1)}★ ({t.review_count}) • {t.years_experience} yrs exp • ₹{Number(t.hourly_rate).toFixed(0)}/hr
              </Text>
              <Text style={{ color: colors.success, fontSize: 12, marginVertical: 4 }}>
                Verified match: fits budget ≤ ₹{matchBudget}/hr &amp; speaks {t.languages?.join(", ") || "English"}
              </Text>
              <PrimaryButton title="Open Find Teachers" onPress={() => router.push("/(student)/explore")} />
            </Card>
          ))}
        </View>
      )}

      {tab === "plan" && (
        <View style={{ gap: 10 }}>
          <Card>
            <TextInput value={planSubject} onChangeText={setPlanSubject} placeholder="Subject" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={planLevel} onChangeText={setPlanLevel} placeholder="Academic Level" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={planObjective} onChangeText={setPlanObjective} placeholder="Learning Objective" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={planDate} onChangeText={setPlanDate} placeholder="Target Date (YYYY-MM-DD)" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={planHours} onChangeText={setPlanHours} keyboardType="numeric" placeholder="Hours / week" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <PrimaryButton title="Generate Structured Study Plan" onPress={createPlan} />
          </Card>
          {plans.map((pl) => (
            <Card key={pl.id}>
              <Text style={{ color: colors.text, fontWeight: "800" }}>{pl.subject} ({pl.academic_level})</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 6 }}>{pl.learning_objective} • Target: {pl.target_date}</Text>
              {pl.plan_items?.map((m) => (
                <Pressable key={m.id} onPress={() => toggleMilestone(pl, m.id)} style={{ paddingVertical: 5 }}>
                  <Text style={{ color: m.completed ? colors.success : colors.text, fontSize: 12 }}>
                    {m.completed ? "☑" : "☐"} {m.weekLabel}: {m.title}
                  </Text>
                </Pressable>
              ))}
            </Card>
          ))}
        </View>
      )}

      {tab === "post" && (
        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800" }}>Verified Teacher Notes</Text>
          {classes.map((cls) => (
            <Card key={cls.id}>
              <Text style={{ color: colors.text, fontWeight: "700" }}>{cls.title}</Text>
              <Text style={{ color: colors.success, fontSize: 12, marginVertical: 4 }}>
                {cls.session_summary || "No teacher session summary recorded yet."}
              </Text>
              <PrimaryButton title="Generate AI Revision Objectives" onPress={() => generatePostClass(cls)} variant="outline" />
            </Card>
          ))}
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: "800" }}>Learning Objectives ({objectives.length})</Text>
          {objectives.map((o) => (
            <Card key={o.id}>
              <Pressable onPress={() => toggleObjective(o)} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ color: colors.text, flex: 1, fontSize: 13 }}>{o.is_completed ? "✓ " : "○ "}{o.title}</Text>
                <StatusPill status={o.is_completed ? "completed" : "pending"} />
              </Pressable>
            </Card>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, marginBottom: 8 },
});
