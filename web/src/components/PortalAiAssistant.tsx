"use client";

import React, { FormEvent, PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bot,
  BookOpen,
  GraduationCap,
  LoaderCircle,
  MessageCircle,
  Minimize2,
  Send,
  Sparkles,
  UserRound,
} from "lucide-react";
import { getFirebaseAuth } from "@/lib/firebase/client";

type PortalRole = "student" | "teacher";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at?: string;
}

interface TeacherRecommendation {
  teacherId: string;
  teacherName: string;
  headline: string;
  primaryQualification: string;
  yearsExperience: number;
  ratingAvg: number;
  reviewCount: number;
  hourlyRate: number;
  matchedSubjects: string[];
  reasons: string[];
}

interface FloatingPosition {
  x: number;
  y: number;
}

const STUDENT_PROMPTS = [
  { label: "Explain a topic", intent: "explain", text: "Explain a difficult topic to me in simple steps. Ask what subject I am studying if needed." },
  { label: "Practice questions", intent: "practice_questions", text: "Create three practice questions for my current subject, from easy to challenging." },
  { label: "Study plan", intent: "study_plan", text: "Help me make a realistic study plan for this week." },
];

const TEACHER_PROMPTS = [
  { label: "Plan a lesson", intent: "lesson_plan", text: "Create a 45-minute lesson plan. Ask me for the subject and learner level if missing." },
  { label: "Make a quiz", intent: "practice_questions", text: "Create a short quiz for my next class. Ask for the subject and learner level if missing." },
  { label: "Draft feedback", intent: "student_feedback", text: "Help me write clear, encouraging, actionable feedback for a learner." },
  { label: "Class prep", intent: "class_prep", text: "Help me prepare for my next tutoring session with a checklist and a warm-up activity." },
];

async function getVerifiedApiHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const user = getFirebaseAuth()?.currentUser;
  if (user) {
    try {
      headers.Authorization = `Bearer ${await user.getIdToken()}`;
    } catch {
      // The secure HttpOnly session cookie remains available as a fallback.
    }
  }
  return headers;
}

export function PortalAiAssistant({ role, profileId }: { role: PortalRole; profileId: string }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"chat" | "recommend">("chat");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [subject, setSubject] = useState("");
  const [level, setLevel] = useState("");
  const [budget, setBudget] = useState("");
  const [recommendations, setRecommendations] = useState<TeacherRecommendation[]>([]);
  const [recommendationSummary, setRecommendationSummary] = useState("");
  const [position, setPosition] = useState<FloatingPosition | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const positionKey = `mentora-ai-position-${profileId}`;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(positionKey);
      if (saved) {
        const parsed = JSON.parse(saved) as FloatingPosition;
        if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
          setPosition({
            x: Math.max(8, Math.min(parsed.x, window.innerWidth - 64)),
            y: Math.max(80, Math.min(parsed.y, window.innerHeight - 76)),
          });
          return;
        }
      }
    } catch {
      // Use the default bottom-right position when saved state is unavailable.
    }
    setPosition({ x: Math.max(12, window.innerWidth - 84), y: Math.max(88, window.innerHeight - 142) });
  }, [positionKey]);

  useEffect(() => {
    const clampOnResize = () => {
      setPosition((current) => current ? {
        x: Math.max(8, Math.min(current.x, window.innerWidth - 64)),
        y: Math.max(80, Math.min(current.y, window.innerHeight - 76)),
      } : current);
    };
    window.addEventListener("resize", clampOnResize);
    return () => window.removeEventListener("resize", clampOnResize);
  }, []);

  const loadMessages = useCallback(async () => {
    if (loaded) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/ai/chat", { cache: "no-store", headers: await getVerifiedApiHeaders() });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not load the assistant.");
      setMessages(Array.isArray(data.messages) ? data.messages.slice(-12) : []);
      setLoaded(true);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load the assistant.");
    } finally {
      setLoading(false);
    }
  }, [loaded]);

  useEffect(() => {
    if (open && mode === "chat") void loadMessages();
  }, [open, mode, loadMessages]);

  const sendMessage = async (event?: FormEvent, messageOverride?: string, intent = "general") => {
    event?.preventDefault();
    const message = (messageOverride ?? draft).trim();
    if (!message || loading) return;
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: await getVerifiedApiHeaders(),
        body: JSON.stringify({ message, intent }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "MENTORA AI could not answer. Try again.");
      if (Array.isArray(data.messages)) setMessages((current) => [...current, ...data.messages].slice(-12));
      if (data.persistenceWarning) setNotice("Your answer is ready, but this message could not be saved to chat history.");
      if (!messageOverride) setDraft("");
      setLoaded(true);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Could not reach MENTORA AI.");
    } finally {
      setLoading(false);
    }
  };

  const findTeachers = async (event: FormEvent) => {
    event.preventDefault();
    if (!subject.trim() || loading) return;
    setLoading(true);
    setError("");
    setRecommendations([]);
    setRecommendationSummary("");
    try {
      const response = await fetch("/api/ai/recommend", {
        method: "POST",
        headers: await getVerifiedApiHeaders(),
        body: JSON.stringify({
          subject: subject.trim(),
          academicLevel: level.trim(),
          maxBudget: budget.trim() ? Number(budget) : null,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not find teacher matches.");
      setRecommendationSummary(String(data.summary || "Verified teacher matches are ready."));
      setRecommendations(Array.isArray(data.recommendations) ? data.recommendations.slice(0, 4) : []);
    } catch (matchError) {
      setError(matchError instanceof Error ? matchError.message : "Could not find teacher matches.");
    } finally {
      setLoading(false);
    }
  };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!position) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: position.x,
      originY: position.y,
      moved: false,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    drag.moved = true;
    const next = {
      x: Math.max(8, Math.min(drag.originX + dx, window.innerWidth - 64)),
      y: Math.max(80, Math.min(drag.originY + dy, window.innerHeight - 76)),
    };
    setPosition(next);
    try {
      window.localStorage.setItem(positionKey, JSON.stringify(next));
    } catch {
      // Dragging remains available if browser storage is disabled.
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    suppressClickRef.current = drag.moved;
    dragRef.current = null;
    if (suppressClickRef.current) window.setTimeout(() => { suppressClickRef.current = false; }, 120);
  };

  const quickPrompts = role === "student" ? STUDENT_PROMPTS : TEACHER_PROMPTS;
  const currentPosition = position ?? { x: 0, y: 0 };

  return (
    <>
      {open && (
        <section
          aria-label={role === "student" ? "Student AI learning assistant" : "Teacher AI teaching assistant"}
          className="fixed bottom-24 right-3 z-[70] flex max-h-[min(78vh,720px)] w-[min(390px,calc(100vw-24px))] flex-col overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.28)] dark:border-slate-700 dark:bg-slate-950 sm:bottom-24 sm:right-5"
        >
          <header className="flex items-center justify-between bg-gradient-to-r from-blue-800 via-indigo-700 to-violet-700 px-4 py-3.5 text-white">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15">
                {role === "student" ? <GraduationCap className="h-5 w-5" /> : <BookOpen className="h-5 w-5" />}
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-extrabold">{role === "student" ? "MENTORA Study Assistant" : "MENTORA Teaching Assistant"}</h2>
                <p className="text-[11px] text-blue-100">{role === "student" ? "Learning help and verified tutor matches" : "Lesson prep, practice and teaching ideas"}</p>
              </div>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close AI assistant" className="rounded-xl p-2 text-white/80 transition hover:bg-white/15 hover:text-white">
              <Minimize2 className="h-4 w-4" />
            </button>
          </header>

          {role === "student" && (
            <div className="flex gap-2 border-b border-slate-100 px-3 py-2 dark:border-slate-800">
              <button type="button" onClick={() => setMode("chat")} className={`rounded-xl px-3 py-1.5 text-xs font-bold ${mode === "chat" ? "bg-blue-700 text-white" : "text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-900"}`}>
                <span className="inline-flex items-center gap-1.5"><MessageCircle className="h-3.5 w-3.5" /> Ask AI</span>
              </button>
              <button type="button" onClick={() => setMode("recommend")} className={`rounded-xl px-3 py-1.5 text-xs font-bold ${mode === "recommend" ? "bg-blue-700 text-white" : "text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-900"}`}>
                <span className="inline-flex items-center gap-1.5"><GraduationCap className="h-3.5 w-3.5" /> Find a teacher</span>
              </button>
            </div>
          )}

          {mode === "chat" ? (
            <>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
                <div className="rounded-2xl bg-blue-50 px-3 py-2.5 text-xs leading-relaxed text-slate-700 dark:bg-blue-950/40 dark:text-slate-200">
                  {role === "student"
                    ? "Ask about a subject, plan practice, or get help using your student portal. For teacher recommendations, choose Find a teacher."
                    : "Ask me to plan a lesson, prepare practice, draft feedback, or organize a class. Review drafts before sharing them with students."}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {quickPrompts.map((prompt) => (
                    <button key={prompt.label} type="button" disabled={loading} onClick={() => void sendMessage(undefined, prompt.text, prompt.intent)} className="rounded-full border border-blue-100 bg-white px-2.5 py-1.5 text-[10px] font-bold text-blue-700 transition hover:bg-blue-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-cyan-300">
                      {prompt.label}
                    </button>
                  ))}
                </div>
                {messages.map((message) => (
                  <div key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3 py-2.5 text-xs leading-relaxed ${message.role === "user" ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-800 dark:bg-slate-900 dark:text-slate-100"}`}>
                      <div className={`mb-1 flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-wide ${message.role === "user" ? "text-blue-100" : "text-blue-700 dark:text-cyan-300"}`}>
                        {message.role === "user" ? <UserRound className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
                        {message.role === "user" ? "You" : "MENTORA AI"}
                      </div>
                      {message.content}
                    </div>
                  </div>
                ))}
                {loading && <div className="flex items-center gap-2 text-xs font-semibold text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Thinking…</div>}
                {notice && <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">{notice}</p>}
                {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
              </div>
              <form onSubmit={(event) => void sendMessage(event)} className="flex items-end gap-2 border-t border-slate-100 p-3 dark:border-slate-800">
                <textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={1200} rows={2} placeholder={role === "student" ? "Ask about learning or your portal…" : "What are you teaching today?"} className="max-h-24 min-h-11 flex-1 resize-none rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none transition focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900" />
                <button type="submit" disabled={!draft.trim() || loading} aria-label="Send message" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-700 text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                  <Send className="h-4 w-4" />
                </button>
              </form>
              <div className="border-t border-slate-100 px-4 py-2 text-[10px] text-slate-400 dark:border-slate-800">
                AI suggestions can be inaccurate. Confirm important academic decisions with a verified educator.
              </div>
            </>
          ) : (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
              <div className="rounded-2xl bg-blue-50 p-3 text-xs leading-relaxed text-slate-700 dark:bg-blue-950/40 dark:text-slate-200">
                Match by subject or course using verified educator profiles, qualifications, ratings, rates, and availability.
              </div>
              <form onSubmit={(event) => void findTeachers(event)} className="space-y-2.5">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  Subject or course
                  <input required value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="e.g. Python, calculus, IELTS" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900" />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Level
                    <input value={level} onChange={(event) => setLevel(event.target.value)} placeholder="Optional" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900" />
                  </label>
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Max ₹ / hour
                    <input inputMode="decimal" value={budget} onChange={(event) => setBudget(event.target.value.replace(/[^\d.]/g, ""))} placeholder="Optional" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900" />
                  </label>
                </div>
                <button type="submit" disabled={!subject.trim() || loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-blue-800 disabled:opacity-50">
                  {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  Find verified matches
                </button>
              </form>
              {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
              {recommendationSummary && <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{recommendationSummary}</p>}
              {recommendations.map((teacher) => (
                <article key={teacher.teacherId} className="rounded-2xl border border-blue-100 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-xs font-extrabold text-slate-900 dark:text-white">{teacher.teacherName}</h3>
                      <p className="mt-0.5 line-clamp-2 text-[10px] text-slate-500">{teacher.headline || teacher.primaryQualification}</p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-emerald-50 px-2 py-1 text-[10px] font-extrabold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">₹{Number(teacher.hourlyRate).toFixed(0)}/hr</span>
                  </div>
                  <p className="mt-2 text-[10px] font-semibold text-slate-600 dark:text-slate-300">★ {Number(teacher.ratingAvg).toFixed(1)} · {teacher.reviewCount} reviews · {teacher.yearsExperience} years experience</p>
                  {teacher.reasons?.[0] && <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-slate-500">{teacher.reasons.slice(0, 2).join(" · ")}</p>}
                  <Link href={`/teachers/${teacher.teacherId}`} className="mt-2 inline-flex items-center gap-1 text-[10px] font-extrabold text-blue-700 hover:underline dark:text-cyan-300">
                    View teacher <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </article>
              ))}
              {recommendationSummary && recommendations.length === 0 && (
                <div className="rounded-2xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
                  No verified teachers matched those filters. Try a broader subject or a higher budget.
                </div>
              )}
              <Link href={`/student/find-teachers${subject.trim() ? `?q=${encodeURIComponent(subject.trim())}` : ""}`} className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline dark:text-cyan-300">
                Browse all teachers <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </section>
      )}

      {!open && (
        <button
          type="button"
          aria-label="Open MENTORA AI assistant. Drag to move."
          title="Drag to move · Open MENTORA AI"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onClick={() => {
            if (suppressClickRef.current) return;
            setOpen(true);
          }}
          style={position ? { left: currentPosition.x, top: currentPosition.y } : undefined}
          className={`fixed z-[71] flex h-14 w-14 touch-none items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-blue-700 via-indigo-600 to-violet-600 text-white shadow-[0_12px_34px_rgba(37,99,235,0.45)] transition hover:scale-105 hover:shadow-[0_16px_42px_rgba(37,99,235,0.5)] active:scale-95 dark:border-slate-900 ${position ? "" : "bottom-24 right-5"}`}
        >
          <Bot className="h-6 w-6" />
          <span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-400 dark:border-slate-900" />
        </button>
      )}
    </>
  );
}
