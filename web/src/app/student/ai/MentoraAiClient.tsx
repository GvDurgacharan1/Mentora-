"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  BookOpen,
  Bot,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Compass,
  FileCheck2,
  Loader2,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import type {
  AiChatMessage,
  AiLearningObjective,
  AiStudyPlan,
  StudentProfile,
  Subject,
} from "@/types/database";
import type { RecommendedTeacherResult } from "@/lib/ai/engine";

interface ClassSummaryRow {
  id: string;
  title: string;
  scheduled_start: string;
  status: string;
  session_summary: string;
  teacher?: { full_name?: string } | null;
  bookings?: { booking_ref?: string; teacher_notes?: string; subjects?: { name?: string } } | null;
}

interface MaterialMiniRow {
  id: string;
  title: string;
  description: string;
  file_name: string;
  subjects?: { name?: string } | null;
}

const SUGGESTED_PROMPTS = [
  { label: "Explain a Difficult Concept", intent: "explain", prompt: "Explain eigenvalues and eigenvectors intuitively with a small 2x2 step-by-step example." },
  { label: "Generate Practice Questions", intent: "practice_questions", prompt: "Generate 3 progressive practice questions on chain rule derivatives and optimization." },
  { label: "Exam Prep Strategy", intent: "exam_prep", prompt: "Help me structure an active-recall exam preparation checklist for midterm calculus." },
  { label: "Questions for My Teacher", intent: "teacher_questions", prompt: "Help me write 3 sharp questions to ask my tutor in our upcoming 1-on-1 session." },
  { label: "Summarize Material", intent: "summarize", prompt: "Summarize the core intuition behind dynamic programming vs greedy algorithms." },
];

export function MentoraAiClient({
  initialTab,
  aiEnabled,
  hasExternalProvider,
  disclaimer,
  studentProfile,
  subjects,
  initialMessages,
  initialPlans,
  classes,
  materials,
  initialObjectives,
}: {
  initialTab: "chat" | "recommend" | "study-plan" | "post-class";
  aiEnabled: boolean;
  hasExternalProvider: boolean;
  disclaimer: string;
  studentProfile: StudentProfile | null;
  subjects: Subject[];
  initialMessages: AiChatMessage[];
  initialPlans: AiStudyPlan[];
  classes: unknown[];
  materials: unknown[];
  initialObjectives: AiLearningObjective[];
}) {
  const [tab, setTab] = useState(initialTab);
  const classRows = classes as ClassSummaryRow[];
  const materialRows = materials as MaterialMiniRow[];

  // Tab 1: AI Chat
  const [messages, setMessages] = useState<AiChatMessage[]>(initialMessages);
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatIntent, setChatIntent] = useState("general");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatErr, setChatErr] = useState<string | null>(null);

  // Tab 2: Smart Teacher Matchmaker
  const [recSubject, setRecSubject] = useState(studentProfile?.preferred_subjects?.[0] || subjects[0]?.name || "");
  const [recLevel, setRecLevel] = useState(studentProfile?.grade_level || "Undergraduate");
  const [recGoals, setRecGoals] = useState(studentProfile?.learning_goals || "");
  const [recLanguage, setRecLanguage] = useState("English");
  const [recDate, setRecDate] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [recBudget, setRecBudget] = useState("75");
  const [recMinExp, setRecMinExp] = useState("0");
  const [recLoading, setRecLoading] = useState(false);
  const [recSummary, setRecSummary] = useState<string | null>(null);
  const [recResults, setRecResults] = useState<RecommendedTeacherResult[]>([]);

  // Tab 3: Personalized Study Plan
  const [plans, setPlans] = useState<AiStudyPlan[]>(initialPlans);
  const [planSubject, setPlanSubject] = useState(subjects[0]?.name || "Mathematics");
  const [planLevel, setPlanLevel] = useState(studentProfile?.grade_level || "Undergraduate");
  const [planObjective, setPlanObjective] = useState("");
  const [planTargetDate, setPlanTargetDate] = useState(() =>
    new Date(Date.now() + 28 * 86_400_000).toISOString().slice(0, 10)
  );
  const [planHours, setPlanHours] = useState("6");
  const [planLoading, setPlanLoading] = useState(false);

  // Tab 4: Post-Class Learning Support
  const [selectedClassId, setSelectedClassId] = useState(classRows[0]?.id ?? "");
  const [selectedMatIds, setSelectedMatIds] = useState<string[]>([]);
  const [customMaterialText, setCustomMaterialText] = useState("");
  const [postLoading, setPostLoading] = useState(false);
  const [postResult, setPostResult] = useState<{
    sessionTitle: string;
    verifiedTeacherNotes: string | null;
    aiSummary: string;
    revisionQuestions: string[];
  } | null>(null);
  const [objectives, setObjectives] = useState<AiLearningObjective[]>(initialObjectives);
  const [newObjTitle, setNewObjTitle] = useState("");

  const visibleMessages = useMemo(
    () => (showSavedOnly ? messages.filter((m) => m.is_saved) : messages),
    [messages, showSavedOnly]
  );

  const selectedClass = classRows.find((c) => c.id === selectedClassId) ?? null;

  if (!aiEnabled) {
    return (
      <div className="space-y-4 rounded-3xl border border-amber-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <Bot className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold">MENTORA AI is Optional &amp; Currently Disabled</h1>
            <p className="text-sm text-slate-500">
              All core booking, teacher discovery, live classes, messaging, and payments work normally without AI.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/student/find-teachers" className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white">
            Find Teachers
          </Link>
          <Link href="/student/bookings" className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold dark:border-slate-700">
            My Bookings
          </Link>
        </div>
      </div>
    );
  }

  const sendChat = async (e?: React.FormEvent, overrideText?: string, overrideIntent?: string) => {
    e?.preventDefault();
    const text = (overrideText ?? chatInput).trim();
    if (!text) return;
    setChatLoading(true);
    setChatErr(null);
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          intent: overrideIntent ?? chatIntent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setChatErr(data.error || "Could not send message to MENTORA AI");
        return;
      }

      if (Array.isArray(data.messages)) {
        setMessages((prev) => [...prev, ...(data.messages as AiChatMessage[])]);
      }
      if (!overrideText) setChatInput("");
    } catch {
      setChatErr("Could not reach MENTORA AI. Check your connection and try again.");
    } finally {
      setChatLoading(false);
    }
  };

  const toggleSaveMessage = async (msg: AiChatMessage) => {
    const res = await fetch("/api/ai/chat", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId: msg.id, isSaved: !msg.is_saved }),
    });
    const data = await res.json();
    if (res.ok && data.message) {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? (data.message as AiChatMessage) : m)));
    }
  };

  const clearConversation = async () => {
    const res = await fetch("/api/ai/chat", { method: "DELETE" });
    if (res.ok) {
      setMessages((prev) => prev.filter((m) => m.is_saved));
    }
  };

  const runRecommend = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecLoading(true);
    setRecSummary(null);
    const res = await fetch("/api/ai/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject: recSubject,
        academicLevel: recLevel,
        learningGoals: recGoals,
        preferredLanguage: recLanguage,
        preferredDate: recDate,
        maxBudget: recBudget ? Number(recBudget) : null,
        minExperience: recMinExp ? Number(recMinExp) : 0,
      }),
    });
    const data = await res.json();
    setRecLoading(false);
    if (res.ok) {
      setRecSummary(data.summary);
      setRecResults((data.recommendations as RecommendedTeacherResult[]) ?? []);
    }
  };

  const createPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlanLoading(true);
    const res = await fetch("/api/ai/study-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject: planSubject,
        academicLevel: planLevel,
        learningObjective: planObjective,
        targetDate: planTargetDate,
        hoursPerWeek: Number(planHours) || 6,
      }),
    });
    const data = await res.json();
    setPlanLoading(false);
    if (res.ok && data.plan) {
      setPlans((prev) => [data.plan as AiStudyPlan, ...prev]);
      setPlanObjective("");
    }
  };

  const toggleMilestone = async (planId: string, milestoneId: string, currentlyCompleted: boolean) => {
    const res = await fetch("/api/ai/study-plan", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId, milestoneId, completed: !currentlyCompleted }),
    });
    const data = await res.json();
    if (res.ok && data.plan) {
      setPlans((prev) => prev.map((p) => (p.id === planId ? (data.plan as AiStudyPlan) : p)));
    }
  };

  const deletePlan = async (id: string) => {
    const res = await fetch(`/api/ai/study-plan?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) setPlans((prev) => prev.filter((p) => p.id !== id));
  };

  const generatePostClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setPostLoading(true);
    const res = await fetch("/api/ai/post-class", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        classId: selectedClassId || undefined,
        materialIds: selectedMatIds,
        customNotes: customMaterialText,
      }),
    });
    const data = await res.json();
    setPostLoading(false);
    if (res.ok) {
      setPostResult({
        sessionTitle: data.sessionTitle,
        verifiedTeacherNotes: data.verifiedTeacherNotes,
        aiSummary: data.aiSummary,
        revisionQuestions: data.revisionQuestions ?? [],
      });
      if (Array.isArray(data.createdObjectives)) {
        setObjectives((prev) => [...(data.createdObjectives as AiLearningObjective[]), ...prev]);
      }
    }
  };

  const toggleObjective = async (obj: AiLearningObjective) => {
    const res = await fetch("/api/ai/post-class", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ objectiveId: obj.id, isCompleted: !obj.is_completed }),
    });
    const data = await res.json();
    if (res.ok && data.objective) {
      setObjectives((prev) => prev.map((o) => (o.id === obj.id ? (data.objective as AiLearningObjective) : o)));
    }
  };

  const addCustomObjective = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newObjTitle.trim()) return;
    const res = await fetch("/api/ai/post-class", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newTitle: newObjTitle }),
    });
    const data = await res.json();
    if (res.ok && data.objective) {
      setObjectives((prev) => [data.objective as AiLearningObjective, ...prev]);
      setNewObjTitle("");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Clear Provenance Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold">MENTORA AI</h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-bold text-purple-800 dark:bg-purple-950 dark:text-purple-200">
              <Sparkles className="h-3 w-3" /> {hasExternalProvider ? "Live Server AI" : "Guided Academic Mode"}
            </span>
          </div>
          <p className="text-sm text-slate-500">
            Smart teacher matching from verified DB records, AI study plans, post-class revision, and concept tutoring.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ["chat", "AI Chat", Bot],
              ["recommend", "Teacher Match", Compass],
              ["study-plan", "Study Plan", Calendar],
              ["post-class", "Post-Class", ClipboardList],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                tab === key
                  ? "bg-gradient-to-r from-blue-700 to-purple-600 text-white shadow-sm"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {/* Mandatory Boundary Notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
          <span>{disclaimer}</span>
        </div>
        <Link href="/student/find-teachers" className="font-bold text-blue-700 hover:underline dark:text-cyan-400">
          Browse All Verified Teachers →
        </Link>
      </div>

      {/* TAB 1: AI CHAT */}
      {tab === "chat" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-extrabold">Suggested Academic Prompts</h2>
            <div className="space-y-2">
              {SUGGESTED_PROMPTS.map((sp) => (
                <button
                  key={sp.label}
                  type="button"
                  onClick={() => {
                    setChatIntent(sp.intent);
                    setChatInput(sp.prompt);
                  }}
                  className="w-full rounded-xl border border-slate-100 bg-[#F0F7FF] p-3 text-left text-xs transition hover:border-blue-400 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="font-bold text-blue-700 dark:text-cyan-300">{sp.label}</div>
                  <div className="mt-0.5 line-clamp-2 text-slate-600 dark:text-slate-400">{sp.prompt}</div>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowSavedOnly((s) => !s)}
                className={`flex-1 rounded-xl border px-3 py-2 text-xs font-bold ${
                  showSavedOnly
                    ? "border-purple-600 bg-purple-600 text-white"
                    : "border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200"
                }`}
              >
                {showSavedOnly ? "Showing Saved Answers" : `Saved Answers (${messages.filter((m) => m.is_saved).length})`}
              </button>
              <button
                type="button"
                onClick={clearConversation}
                title="Clear unsaved chat messages"
                className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 dark:border-red-900"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear
              </button>
            </div>
          </div>

          <div className="flex flex-col rounded-2xl border border-blue-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
            <div className="flex-1 space-y-3 overflow-y-auto p-5 max-h-[520px]">
              {visibleMessages.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-500">
                  Ask MENTORA AI to explain concepts, generate practice questions, prep for exams, summarize notes, or draft questions for your teacher.
                </div>
              ) : (
                visibleMessages.map((m) => {
                  const isUser = m.role === "user";
                  return (
                    <div key={m.id} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                          isUser
                            ? "bg-blue-700 text-white"
                            : "border border-purple-100 bg-[#F8FAFF] text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                        }`}
                      >
                        {!isUser && (
                          <div className="mb-1.5 flex items-center justify-between gap-3">
                            <span className="inline-flex items-center gap-1 rounded bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800 dark:bg-purple-950 dark:text-purple-200">
                              <Sparkles className="h-3 w-3" /> AI-Generated Suggestion
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleSaveMessage(m)}
                              className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                                m.is_saved ? "text-amber-600" : "text-slate-400 hover:text-amber-600"
                              }`}
                            >
                              <Bookmark className={`h-3.5 w-3.5 ${m.is_saved ? "fill-current" : ""}`} />
                              {m.is_saved ? "Saved" : "Save"}
                            </button>
                          </div>
                        )}
                        {m.content}
                      </div>
                    </div>
                  );
                })
              )}
              {chatLoading && (
                <div className="flex items-center gap-2 text-xs text-purple-600">
                  <Loader2 className="h-4 w-4 animate-spin" /> MENTORA AI is preparing a structured study response...
                </div>
              )}
              {chatErr && (
                <div className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{chatErr}</div>
              )}
            </div>

            <form onSubmit={(e) => sendChat(e)} className="border-t border-slate-100 p-4 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap gap-2">
                <select
                  value={chatIntent}
                  onChange={(e) => setChatIntent(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="general">General Study Help</option>
                  <option value="explain">Explain Difficult Concept</option>
                  <option value="practice_questions">Practice Questions</option>
                  <option value="summarize">Summarize Material</option>
                  <option value="exam_prep">Exam Preparation</option>
                  <option value="teacher_questions">Questions for Teacher</option>
                  <option value="study_plan">Quick Study Roadmap</option>
                </select>
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask a question, paste study notes to summarize, or request practice questions..."
                  className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  disabled={chatLoading || !chatInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" /> Ask AI
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: SMART TEACHER RECOMMENDATION */}
      {tab === "recommend" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={runRecommend}
            className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-base font-extrabold">Smart Teacher Matchmaker</h2>
            <p className="text-xs text-slate-500">
              Ranks ONLY database-verified teachers using real qualifications, ratings, availability, language, and budget.
            </p>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">Subject</label>
              <input
                list="ai-subjects"
                value={recSubject}
                onChange={(e) => setRecSubject(e.target.value)}
                placeholder="e.g., Calculus, Physics, Algorithms"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <datalist id="ai-subjects">
                {subjects.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">Academic Level</label>
                <input
                  value={recLevel}
                  onChange={(e) => setRecLevel(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">Language</label>
                <input
                  value={recLanguage}
                  onChange={(e) => setRecLanguage(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">Date</label>
                <input
                  type="date"
                  value={recDate}
                  onChange={(e) => setRecDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">Max $/hr</label>
                <input
                  type="number"
                  min={5}
                  value={recBudget}
                  onChange={(e) => setRecBudget(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">Min Yrs</label>
                <input
                  type="number"
                  min={0}
                  value={recMinExp}
                  onChange={(e) => setRecMinExp(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">Learning Goals</label>
              <textarea
                rows={2}
                value={recGoals}
                onChange={(e) => setRecGoals(e.target.value)}
                placeholder="Exam prep, step-by-step derivations, coding interviews..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={recLoading}
              className="w-full rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 py-2.5 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
            >
              {recLoading ? "Matching Verified Educators..." : "Find Recommended Teachers"}
            </button>
          </form>

          <div className="space-y-4 lg:col-span-2">
            {recSummary && (
              <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 text-xs font-medium text-blue-950 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                {recSummary}
              </div>
            )}

            {recResults.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                Submit your criteria to see transparent recommendations grounded strictly in verified teacher database profiles.
              </div>
            ) : (
              recResults.map((r) => (
                <div
                  key={r.teacherId}
                  className="space-y-3 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-base font-extrabold">{r.teacherName}</span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                          <ShieldCheck className="h-3.5 w-3.5" /> Verified Educator
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">
                        {r.primaryQualification} • {r.yearsExperience} yrs exp •{" "}
                        <span className="inline-flex items-center gap-0.5 font-bold text-amber-600">
                          <Star className="h-3 w-3 fill-current" /> {r.ratingAvg.toFixed(1)}
                        </span>{" "}
                        ({r.reviewCount} reviews) • {r.languages.join(", ")}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-extrabold text-blue-700 dark:text-cyan-400">
                        ₹{r.hourlyRate.toFixed(2)}/hr
                      </div>
                      <div className="text-[11px] text-slate-400 capitalize">{r.teachingMode.replace("_", " ")}</div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#F0F7FF] p-3 text-xs dark:bg-slate-950">
                    <div className="mb-1 font-bold text-blue-800 dark:text-cyan-300">Why Recommended (Verified Facts):</div>
                    <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                      {r.reasons.map((reason, idx) => (
                        <li key={idx}>{reason}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">
                      {r.nextVerifiedSlotIso
                        ? `Verified open slot (${recDate}): ${r.nextVerifiedSlotIso.slice(11, 16)} UTC`
                        : "Check full calendar on teacher profile"}
                    </span>
                    <Link
                      href={`/teachers/${r.teacherId}`}
                      className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800"
                    >
                      View Profile &amp; Book →
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PERSONALIZED STUDY PLAN */}
      {tab === "study-plan" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={createPlan}
            className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-base font-extrabold">Build Personalized Study Plan</h2>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">Learning Subject</label>
              <input
                required
                list="plan-subjects"
                value={planSubject}
                onChange={(e) => setPlanSubject(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <datalist id="plan-subjects">
                {subjects.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">Current Academic Level</label>
              <input
                required
                value={planLevel}
                onChange={(e) => setPlanLevel(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">Learning Objective</label>
              <textarea
                required
                rows={2}
                value={planObjective}
                onChange={(e) => setPlanObjective(e.target.value)}
                placeholder="e.g., Master integrals & score 90%+ on final exam"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">Target Date</label>
                <input
                  required
                  type="date"
                  value={planTargetDate}
                  onChange={(e) => setPlanTargetDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">Study Hours / Week</label>
                <input
                  required
                  type="number"
                  min={1}
                  max={60}
                  value={planHours}
                  onChange={(e) => setPlanHours(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={planLoading}
              className="w-full rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 py-2.5 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
            >
              {planLoading ? "Generating Roadmap..." : "Generate Structured Plan"}
            </button>
          </form>

          <div className="space-y-4 lg:col-span-2">
            {plans.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                No study plans generated yet. Enter your subject, objective, target date, and weekly study hours to build a tracked roadmap.
              </div>
            ) : (
              plans.map((pl) => {
                const doneCount = (pl.plan_items ?? []).filter((m) => m.completed).length;
                const totalCount = Math.max(1, (pl.plan_items ?? []).length);
                const pct = Math.round((doneCount / totalCount) * 100);
                return (
                  <div
                    key={pl.id}
                    className="space-y-3 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-base font-extrabold">{pl.subject}</span>
                          <span className="rounded bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-700 dark:bg-purple-950 dark:text-purple-200">
                            AI Plan • {pl.academic_level}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          Goal: {pl.learning_objective} • Target: {pl.target_date} • {pl.hours_per_week} hrs/wk
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deletePlan(pl.id)}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold">
                        <span>Milestone Progress</span>
                        <span>{pct}% ({doneCount}/{totalCount})</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      {(pl.plan_items ?? []).map((ms) => (
                        <div
                          key={ms.id}
                          className={`rounded-xl border p-3 text-xs transition ${
                            ms.completed
                              ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/20"
                              : "border-slate-100 bg-[#F8FAFF] dark:border-slate-800 dark:bg-slate-950"
                          }`}
                        >
                          <label className="flex cursor-pointer items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={ms.completed}
                              onChange={() => toggleMilestone(pl.id, ms.id, ms.completed)}
                              className="mt-0.5"
                            />
                            <div className="flex-1">
                              <div className="font-bold">
                                {ms.weekLabel}: {ms.title}
                              </div>
                              <div className="text-slate-500">{ms.description}</div>
                              <ul className="mt-1 list-disc pl-4 text-[11px] text-slate-600 dark:text-slate-400">
                                {ms.tasks.map((t, i) => (
                                  <li key={i}>{t}</li>
                                ))}
                              </ul>
                            </div>
                          </label>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 4: POST-CLASS LEARNING SUPPORT */}
      {tab === "post-class" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <form
              onSubmit={generatePostClass}
              className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="text-base font-extrabold">Post-Class Revision &amp; Note Synthesis</h2>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  1. Select Class Session (Verified Teacher Notes)
                </label>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">-- Optional: Select a scheduled/completed class --</option>
                  {classRows.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.teacher?.full_name || "Educator"} • {c.status})
                    </option>
                  ))}
                </select>
              </div>

              {selectedClass && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs dark:border-emerald-900/50 dark:bg-emerald-950/30">
                  <div className="mb-1 flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-300">
                    <FileCheck2 className="h-4 w-4" /> Verified Teacher Guidance ({selectedClass.teacher?.full_name || "Teacher"})
                  </div>
                  <div className="text-slate-700 dark:text-slate-200">
                    {selectedClass.session_summary || selectedClass.bookings?.teacher_notes || "No session summary uploaded by educator yet."}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  2. Select Uploaded Learning Materials
                </label>
                <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-xl border border-slate-100 p-2.5 text-xs dark:border-slate-800">
                  {materialRows.length === 0 ? (
                    <span className="text-slate-400">No uploaded class materials available yet.</span>
                  ) : (
                    materialRows.map((m) => (
                      <label key={m.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selectedMatIds.includes(m.id)}
                          onChange={(e) =>
                            setSelectedMatIds((prev) =>
                              e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                            )
                          }
                        />
                        <BookOpen className="h-3.5 w-3.5 text-blue-600" />
                        <span className="font-semibold">{m.title}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                  Or Paste Additional Excerpt / Lecture Notes
                </label>
                <textarea
                  rows={2}
                  value={customMaterialText}
                  onChange={(e) => setCustomMaterialText(e.target.value)}
                  placeholder="Optional excerpt from slides or textbook..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <button
                type="submit"
                disabled={postLoading}
                className="w-full rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 py-2.5 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
              >
                {postLoading ? "Analyzing Notes & Materials..." : "Generate Summary & Revision Questions"}
              </button>
            </form>

            {postResult && (
              <div className="space-y-3 rounded-2xl border border-purple-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold">{postResult.sessionTitle}</span>
                  <span className="inline-flex items-center gap-1 rounded bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800 dark:bg-purple-950 dark:text-purple-200">
                    <Sparkles className="h-3 w-3" /> AI-Generated Revision
                  </span>
                </div>
                <p className="text-xs leading-relaxed whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                  {postResult.aiSummary}
                </p>
                <div className="space-y-1.5 rounded-xl bg-[#F0F7FF] p-3.5 text-xs dark:bg-slate-950">
                  <div className="font-bold text-blue-800 dark:text-cyan-300">Revision Questions</div>
                  {postResult.revisionQuestions.map((q, idx) => (
                    <div key={idx} className="text-slate-700 dark:text-slate-300">{q}</div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Learning Objectives Tracker */}
          <div className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-extrabold">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" /> Tracked Learning Objectives
              </h2>
              <StatusBadge status={objectives.every((o) => o.is_completed) && objectives.length > 0 ? "completed" : "active"} />
            </div>

            <form onSubmit={addCustomObjective} className="flex gap-2">
              <input
                value={newObjTitle}
                onChange={(e) => setNewObjTitle(e.target.value)}
                placeholder="Add custom objective..."
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button type="submit" className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white">
                Add
              </button>
            </form>

            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {objectives.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  Generate a post-class review or add an objective above to track completed takeaways.
                </p>
              ) : (
                objectives.map((obj) => (
                  <label
                    key={obj.id}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 text-xs transition ${
                      obj.is_completed
                        ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/20"
                        : "border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-950"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={obj.is_completed}
                        onChange={() => toggleObjective(obj)}
                      />
                      <span className={obj.is_completed ? "line-through text-slate-400" : "font-semibold"}>
                        {obj.title}
                      </span>
                    </div>
                    <span className="text-[10px] uppercase text-slate-400">
                      {obj.source.replace("_", " ")}
                    </span>
                  </label>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
