import { getServerAiConfig } from "@/lib/env";
import { generateSlotsForDate, type BusySlot } from "@/lib/booking/slots";
import type { AvailabilitySlot } from "@/types/database";

export const AI_ACADEMIC_DISCLAIMER =
  "AI-generated educational suggestion — always verify exam details, syllabi, and formal feedback with a verified MENTORA educator.";

export interface TeacherCandidateRow {
  id: string;
  headline: string;
  bio: string;
  primary_qualification: string;
  years_experience: number;
  hourly_rate: number;
  rating_avg: number;
  review_count: number;
  languages: string[];
  teaching_mode: string;
  teaching_methodology: string;
  verification_status: string;
  profiles?: { full_name?: string; avatar_url?: string | null } | null;
}

export interface TeacherSubjectCandidate {
  teacher_id: string;
  subject_id: string;
  hourly_rate: number;
  proficiency_level: string;
  subjects?: { id: string; name: string; category?: string } | null;
}

export interface RecommendationCriteria {
  subject?: string;
  academicLevel?: string;
  learningGoals?: string;
  preferredLanguage?: string;
  preferredDate?: string; // YYYY-MM-DD
  maxBudget?: number | null;
  minExperience?: number | null;
}

export interface RecommendedTeacherResult {
  teacherId: string;
  teacherName: string;
  headline: string;
  primaryQualification: string;
  yearsExperience: number;
  ratingAvg: number;
  reviewCount: number;
  hourlyRate: number;
  languages: string[];
  teachingMode: string;
  matchedSubjects: string[];
  nextVerifiedSlotIso: string | null;
  score: number;
  reasons: string[];
}

/**
 * Recommends ONLY database-verified (verification_status = 'approved') educators.
 * Never fabricates ratings, experience, qualifications, or open time slots.
 */
export function scoreAndRecommendTeachers(
  criteria: RecommendationCriteria,
  teachers: TeacherCandidateRow[],
  teacherSubjects: TeacherSubjectCandidate[],
  availabilitySlots: AvailabilitySlot[],
  busySlots: Array<BusySlot & { teacher_id?: string }>
): RecommendedTeacherResult[] {
  const verifiedOnly = teachers.filter((t) => t.verification_status === "approved");
  const subjQuery = (criteria.subject || "").trim().toLowerCase();
  const levelQuery = (criteria.academicLevel || "").trim().toLowerCase();
  const goalTokens = (criteria.learningGoals || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const langQuery = (criteria.preferredLanguage || "").trim().toLowerCase();
  const targetDate =
    criteria.preferredDate && /^\d{4}-\d{2}-\d{2}$/.test(criteria.preferredDate)
      ? criteria.preferredDate
      : new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

  const scored: RecommendedTeacherResult[] = [];

  for (const t of verifiedOnly) {
    const tSubs = teacherSubjects.filter((ts) => ts.teacher_id === t.id);
    const subNames = tSubs
      .map((ts) => ts.subjects?.name || "")
      .filter(Boolean);

    // Determine real rate for matched subject (or default profile hourly_rate)
    const matchedSubjectRow = subjQuery
      ? tSubs.find((ts) => (ts.subjects?.name || "").toLowerCase().includes(subjQuery))
      : tSubs[0];
    const effectiveRate = Number(matchedSubjectRow?.hourly_rate ?? t.hourly_rate);

    if (criteria.maxBudget != null && criteria.maxBudget > 0 && effectiveRate > criteria.maxBudget) {
      continue;
    }
    if (criteria.minExperience != null && t.years_experience < criteria.minExperience) {
      continue;
    }

    const tLangs = Array.isArray(t.languages) && t.languages.length > 0 ? t.languages : ["English"];
    if (langQuery && !tLangs.some((l) => (l || "").toLowerCase().includes(langQuery))) {
      continue;
    }

    let score = 0;
    const reasons: string[] = [];

    // 1. Subject match
    if (subjQuery) {
      const subHit = subNames.some((n) => n.toLowerCase().includes(subjQuery));
      if (subHit) {
        score += 35;
        reasons.push(`Teaches requested subject (${subNames.filter((n) => n.toLowerCase().includes(subjQuery)).join(", ")})`);
      } else {
        // Soft text search in bio/headline
        const profileText = `${t.headline} ${t.bio}`.toLowerCase();
        if (profileText.includes(subjQuery)) {
          score += 15;
          reasons.push(`Profile background mentions "${criteria.subject}"`);
        } else {
          continue; // Strict relevance: if subject is requested and teacher doesn't offer it, skip
        }
      }
    } else if (subNames.length > 0) {
      score += 10;
      reasons.push(`Specializes in ${subNames.slice(0, 3).join(", ")}`);
    }

    // 2. Academic level match
    if (levelQuery) {
      const levelHit = tSubs.some((ts) => {
        const levelText = (ts.proficiency_level || "").toLowerCase();
        return (
          levelText === "all_levels" ||
          levelText.includes(levelQuery) ||
          levelQuery.includes(levelText)
        );
      });
      if (levelHit) {
        score += 12;
        reasons.push(`Covers ${criteria.academicLevel} level`);
      }
    }

    // 3. Language match
    if (langQuery) {
      score += 15;
      reasons.push(`Fluent in ${tLangs.join(", ")}`);
    }

    // 4. Verified Availability check (using actual DB availability + busy slots only)
    const tAvail = availabilitySlots.filter((a) => a.teacher_id === t.id);
    const tBusy = busySlots.filter((b) => !b.teacher_id || b.teacher_id === t.id);
    let nextVerifiedSlotIso: string | null = null;
    if (tAvail.some((a) => !a.is_blocked)) {
      const daySlots = generateSlotsForDate(targetDate, tAvail, tBusy, 60, Date.now(), "UTC");
      const openSlot = daySlots.find((s) => s.isAvailable);
      if (openSlot) {
        nextVerifiedSlotIso = openSlot.startIso;
        score += 15;
        reasons.push(`Verified open slot on ${targetDate} (${openSlot.startIso.slice(11, 16)} UTC)`);
      }
    }

    // 5. Verified Ratings, Experience & Budget Fit
    const ratingVal = Number(t.rating_avg || 0);
    const expYears = Number(t.years_experience || 0);
    if (ratingVal >= 4.0) {
      score += Math.round(ratingVal * 4);
      reasons.push(`Verified rating ${ratingVal.toFixed(1)}★ (${t.review_count} review${t.review_count === 1 ? "" : "s"})`);
    }
    if (expYears > 0) {
      score += Math.min(12, expYears);
      reasons.push(`${expYears} yrs teaching experience (${t.primary_qualification || "Verified credential"})`);
    }
    if (criteria.maxBudget != null && criteria.maxBudget > 0) {
      reasons.push(`Fits your budget (₹${effectiveRate.toFixed(2)}/hr ≤ ₹${Number(criteria.maxBudget).toFixed(2)}/hr)`);
    }

    // 6. Learning Goals match against real profile text
    if (goalTokens.length > 0) {
      const corpus = `${t.headline} ${t.bio} ${t.teaching_methodology}`.toLowerCase();
      const matchedGoals = goalTokens.filter((tok) => corpus.includes(tok));
      if (matchedGoals.length > 0) {
        score += Math.min(15, matchedGoals.length * 5);
        reasons.push(`Aligns with goal focus (${matchedGoals.slice(0, 3).join(", ")})`);
      }
    }

    scored.push({
      teacherId: t.id,
      teacherName: t.profiles?.full_name || "Verified MENTORA Educator",
      headline: t.headline || "Verified Academic Educator",
      primaryQualification: t.primary_qualification || "Verified Educator",
      yearsExperience: expYears,
      ratingAvg: ratingVal,
      reviewCount: Number(t.review_count || 0),
      hourlyRate: effectiveRate,
      languages: tLangs,
      teachingMode: t.teaching_mode || "online",
      matchedSubjects: subNames,
      nextVerifiedSlotIso,
      score,
      reasons,
    });
  }

  return scored.sort((a, b) => b.score - a.score || b.ratingAvg - a.ratingAvg);
}

/**
 * Calls server-only Gemini or OpenAI API if configured.
 * Returns null provider fallback cleanly if no external key exists or if upstream fails.
 */
export async function callServerAiModel(
  systemInstruction: string,
  userPrompt: string
): Promise<{ provider: "gemini" | "openai" | "guided"; text: string | null }> {
  const cfg = getServerAiConfig();
  if (!cfg.enabled) {
    return { provider: "guided", text: null };
  }

  if (cfg.hasGeminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.geminiModel)}:generateContent?key=${encodeURIComponent(cfg.geminiApiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 1200 },
          }),
        }
      );
      if (res.ok) {
        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof text === "string" && text.trim()) {
          return { provider: "gemini", text: text.trim() };
        }
      }
    } catch {
      // Fallback below
    }
  }

  if (cfg.hasOpenAiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.openaiApiKey}`,
        },
        body: JSON.stringify({
          model: cfg.openaiModel,
          temperature: 0.4,
          max_tokens: 1200,
          messages: [
            { role: "system", content: systemInstruction },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const text = json?.choices?.[0]?.message?.content;
        if (typeof text === "string" && text.trim()) {
          return { provider: "openai", text: text.trim() };
        }
      }
    } catch {
      // Fallback cleanly
    }
  }

  return { provider: "guided", text: null };
}

export interface StudyMilestoneItem {
  id: string;
  weekLabel: string;
  title: string;
  description: string;
  tasks: string[];
  completed: boolean;
}

/**
 * Deterministic academic study roadmap generator used directly when no external LLM key is configured
 * or when LLM output cannot be parsed cleanly.
 */
export function buildStructuredStudyPlan(params: {
  subject: string;
  academicLevel: string;
  learningObjective: string;
  targetDate: string;
  hoursPerWeek: number;
}): StudyMilestoneItem[] {
  const targetMs = new Date(`${params.targetDate}T12:00:00Z`).getTime();
  const diffDays = Number.isNaN(targetMs)
    ? 28
    : Math.max(7, Math.round((targetMs - Date.now()) / 86_400_000));
  const totalWeeks = Math.min(8, Math.max(2, Math.ceil(diffDays / 7)));
  const hrs = Math.max(1, params.hoursPerWeek || 5);

  const phases = [
    {
      title: `Foundations & Core Terminology in ${params.subject}`,
      focus: `Build diagnostic mastery appropriate for ${params.academicLevel} level and map prerequisite gaps.`,
      tasks: [
        `Review fundamental concepts and notation (${Math.max(1, Math.round(hrs * 0.4))}h)`,
        `Complete 8–10 warm-up concept exercises (${Math.max(1, Math.round(hrs * 0.4))}h)`,
        `Prepare 3 questions to verify with your MENTORA educator`,
      ],
    },
    {
      title: `Guided Problem Solving & Core Methods`,
      focus: `Apply core principles toward: ${params.learningObjective}.`,
      tasks: [
        `Work through 2 worked problem sets step-by-step`,
        `Summarize key formulas/rules into concise study flashcards`,
        `Book a 1-on-1 review session to check solution methodology`,
      ],
    },
    {
      title: `Applied Practice & Error Analysis`,
      focus: `Tackle medium-to-hard scenarios and strengthen weak subtopics.`,
      tasks: [
        `Complete a timed 45-minute topic drill`,
        `Catalog recurring mistakes and review teacher session notes`,
        `Summarize tricky edge cases cleanly`,
      ],
    },
    {
      title: `Exam Simulation & Objective Readiness Check`,
      focus: `Synthesize ${params.subject} mastery ahead of target date (${params.targetDate}).`,
      tasks: [
        `Attempt a full-length timed mock assessment`,
        `Review solutions and discuss remaining questions with your teacher`,
        `Final light revision using your saved MENTORA AI notes`,
      ],
    },
  ];

  return Array.from({ length: totalWeeks }, (_, idx) => {
    const template = phases[Math.min(phases.length - 1, Math.floor((idx * phases.length) / totalWeeks))];
    return {
      id: `ms-${idx + 1}`,
      weekLabel: `Week ${idx + 1} (${hrs} hrs/wk)`,
      title: template.title,
      description: template.focus,
      tasks: template.tasks,
      completed: false,
    };
  });
}

export function buildPostClassGuidedSupport(params: {
  sessionTitle: string;
  teacherNotes: string;
  materials: Array<{ title: string; description: string }>;
}) {
  const cleanNotes = params.teacherNotes.trim();
  const baseTopic = params.sessionTitle || "Recent Tutoring Session";
  const noteSentences = cleanNotes
    ? cleanNotes
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 8)
    : [];

  const materialBullets = params.materials.map(
    (m) => `${m.title}${m.description ? `: ${m.description}` : ""}`
  );

  const summaryParts = [
    noteSentences.length > 0
      ? `Summary grounded in your teacher's notes for ${baseTopic}: ${noteSentences.slice(0, 3).join(" ")}`
      : `Post-class summary framework for ${baseTopic}. Add or select a session with teacher notes for deeper specifics.`,
    materialBullets.length > 0
      ? `Uploaded learning materials referenced: ${materialBullets.join(" • ")}`
      : "",
  ].filter(Boolean);

  const revisionQuestions = [
    `1. What was the core problem-solving method covered in ${baseTopic}, and when does it apply?`,
    `2. Explain the main takeaway from your teacher's notes in your own words without looking at formulas.`,
    noteSentences[0]
      ? `3. Walk through an example related to: "${noteSentences[0].slice(0, 90)}"`
      : `3. Solve one fresh practice problem on ${baseTopic} and check every intermediate step.`,
    params.materials[0]
      ? `4. Review "${params.materials[0].title}" and identify one concept you still want verified by your teacher.`
      : `4. Write down one follow-up question to ask your educator before your next session.`,
  ];

  const objectives = [
    ...(noteSentences.slice(0, 2).map((s) => `Master concept: ${s.slice(0, 110)}`)),
    `Complete revision check on ${baseTopic}`,
    ...(params.materials.slice(0, 2).map((m) => `Review material: ${m.title}`)),
  ];

  return {
    summary: summaryParts.join("\n\n"),
    revisionQuestions,
    objectives,
  };
}

export function buildGuidedAcademicChatReply(intent: string, prompt: string): string {
  const clean = prompt.trim();
  switch (intent) {
    case "practice_questions":
      return [
        `### AI Practice Questions (Self-Study Set)`,
        `Topic focus: "${clean}"`,
        ``,
        `1. **Conceptual Check:** Define the core rule behind this topic and state two boundary conditions where it holds.`,
        `2. **Worked Application:** Set up a step-by-step solution strategy before computing final values—show each transformation clearly.`,
        `3. **Error Detection:** Where do students most commonly lose points on "${clean.slice(0, 70)}"? Write a short verification check.`,
        ``,
        `💡 *Tip: Bring your written attempts to your next 1-on-1 MENTORA session for verified educator grading.*`,
      ].join("\n");
    case "exam_prep":
      return [
        `### AI Exam Preparation Checklist`,
        `Target focus: "${clean}"`,
        ``,
        `- **60% Active Recall:** Close notes and solve 5 timed problems under exam timing rules.`,
        `- **25% Mistake Log:** Re-work only problems you got wrong previously and note the exact step that failed.`,
        `- **15% Teacher Q&A:** List any ambiguous edge cases to confirm directly with a verified MENTORA educator.`,
      ].join("\n");
    case "teacher_questions":
      return [
        `### Suggested Questions to Ask Your Teacher`,
        `Based on "${clean}", here are focused questions you can send in MENTORA Chat:`,
        ``,
        `1. "Could we walk through one worked example of ${clean.slice(0, 60)} step-by-step during the first 10 minutes?"`,
        `2. "Which common misconception should I watch out for when solving this under exam timing?"`,
        `3. "After class, which specific exercises or uploaded materials do you recommend I practice next?"`,
      ].join("\n");
    case "summarize":
      return [
        `### AI Study Material Summary Framework`,
        `Input excerpt / focus: "${clean.slice(0, 140)}"`,
        ``,
        `- **Core Thesis / Rule:** Identify the primary definition or governing equation first.`,
        `- **Key Steps / Evidence:** Break the explanation into 3–4 logical steps rather than memorizing verbatim.`,
        `- **Action Check:** Write a 2-sentence summary and verify key claims against your teacher's uploaded PDF notes.`,
      ].join("\n");
    case "study_plan":
      return [
        `### AI Quick Study Plan Suggestion`,
        `For "${clean}":`,
        ``,
        `- **Days 1–2:** Concept foundations + review teacher notes`,
        `- **Days 3–4:** Guided practice problems + error review`,
        `- **Day 5:** Timed mini-quiz + prepare follow-up questions for your MENTORA educator`,
        ``,
        `Use the **Study Plan** tab in MENTORA AI to save a tracked multi-week milestone roadmap to your profile.`,
      ].join("\n");
    default:
      return [
        `### AI Concept Breakdown`,
        `Topic: "${clean}"`,
        ``,
        `1. **Intuition First:** Break the idea into what inputs change and what outcome follows.`,
        `2. **Structured Steps:** Write down the governing definition/principle, apply it to a minimal case, then generalize.`,
        `3. **Verify Mastery:** Try explaining the concept in 3 plain sentences—then ask your MENTORA teacher in class or chat for verified feedback.`,
      ].join("\n");
  }
}

/** Practical teacher-facing drafts that remain subject to educator review. */
export function buildGuidedTeacherChatReply(intent: string, prompt: string): string {
  const clean = prompt.trim();
  switch (intent) {
    case "lesson_plan":
      return [
        `### Lesson plan draft`,
        `Focus: "${clean}"`,
        ``,
        `1. **Warm-up (5 min):** Ask a quick question that checks the prerequisite idea.`,
        `2. **Learning goal (3 min):** State one observable outcome for the session.`,
        `3. **Model (10 min):** Demonstrate a worked example and narrate the decisions.`,
        `4. **Guided practice (15 min):** Solve one example together, then let the learner lead the next.`,
        `5. **Independent check (7 min):** Give a short task aligned to the learning goal.`,
        `6. **Exit ticket (5 min):** Ask the learner to explain one idea and name one question.`,
        ``,
        `Adjust the timings and examples to the learner's level and your course requirements.`,
      ].join("\n");
    case "practice_questions":
      return [
        `### Practice set draft`,
        `Topic: "${clean}"`,
        ``,
        `1. **Recall:** Define the key term or rule and give one example.`,
        `2. **Apply:** Work through a new example and show each step.`,
        `3. **Explain:** Compare two approaches and justify which is more suitable.`,
        `4. **Reflect:** Identify a likely misconception and write a check for it.`,
        ``,
        `Review the wording, difficulty, and answer key before sharing with students.`,
      ].join("\n");
    case "student_feedback":
      return [
        `### Feedback draft`,
        `Use this structure for "${clean}":`,
        ``,
        `- **What is working:** Name one specific strength and point to evidence.`,
        `- **Next step:** Identify one skill to improve and describe a small action to practice it.`,
        `- **Encouragement:** Set a realistic next goal and invite the learner to ask questions.`,
        ``,
        `Keep feedback respectful, specific, and based on work you have reviewed.`,
      ].join("\n");
    case "class_prep":
      return [
        `### Class preparation checklist`,
        `For: "${clean}"`,
        ``,
        `- Confirm the session goal and the learner's starting point.`,
        `- Prepare one warm-up, one modeled example, and two practice tasks.`,
        `- Check that any links or files open and are appropriate for the learner.`,
        `- Leave time for questions, a recap, and one clear next step.`,
      ].join("\n");
    default:
      return [
        `### Teaching support`,
        `Request: "${clean}"`,
        ``,
        `I can help draft lesson outlines, practice questions, class recaps, and student feedback.`,
        `Share the subject and learner level for a more focused draft. Review generated material before using it in class.`,
      ].join("\n");
  }
}
