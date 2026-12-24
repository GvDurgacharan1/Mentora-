import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockAdminDb, mockSession } = vi.hoisted(() => ({
  mockAdminDb: { current: null as unknown },
  mockSession: {
    current: {
      configured: true,
      uid: null as string | null,
      email: null as string | null,
      emailVerified: true,
      profile: null as Record<string, unknown> | null,
    },
  },
}));

vi.mock("@/lib/firebase/admin", () => ({
  getAdminDb: vi.fn(() => mockAdminDb.current),
}));

vi.mock("@/lib/firebase/session", () => ({
  getVerifiedServerSession: vi.fn(async () => mockSession.current),
}));

import {
  buildGuidedAcademicChatReply,
  buildStructuredStudyPlan,
  scoreAndRecommendTeachers,
} from "@/lib/ai/engine";
import { POST as recommendPost } from "@/app/api/ai/recommend/route";
import { GET as chatGet, POST as chatPost, PATCH as chatPatch, DELETE as chatDelete } from "@/app/api/ai/chat/route";
import { POST as studyPlanPost, PATCH as studyPlanPatch } from "@/app/api/ai/study-plan/route";
import { POST as postClassPost } from "@/app/api/ai/post-class/route";

function createAiDb(seed: Record<string, Record<string, Record<string, unknown>>> = {}) {
  const store: Record<string, Record<string, Record<string, unknown>>> = structuredClone(seed);
  let seq = 0;

  return {
    store,
    batch() {
      const ops: Array<() => void> = [];
      return {
        set(ref: { _set: (d: Record<string, unknown>) => void }, data: Record<string, unknown>) {
          ops.push(() => ref._set(data));
        },
        delete(ref: { _delete: () => void }) {
          ops.push(() => ref._delete());
        },
        async commit() {
          ops.forEach((op) => op());
        },
      };
    },
    collection(name: string) {
      store[name] = store[name] || {};
      const makeDocRef = (id: string) => ({
        id,
        _set(data: Record<string, unknown>) {
          store[name][id] = structuredClone(data);
        },
        _delete() {
          delete store[name][id];
        },
        async get() {
          const d = store[name]?.[id];
          return { exists: Boolean(d), id, data: () => (d ? structuredClone(d) : undefined) };
        },
        async set(data: Record<string, unknown>) {
          store[name][id] = structuredClone(data);
        },
        async update(patch: Record<string, unknown>) {
          store[name][id] = { ...(store[name][id] || {}), ...structuredClone(patch) };
        },
      });
      const makeQuery = (filters: Array<{ f: string; v: unknown }> = []) => ({
        where(f: string, _op: string, v: unknown) {
          return makeQuery([...filters, { f, v }]);
        },
        orderBy() {
          return makeQuery(filters);
        },
        limit() {
          return makeQuery(filters);
        },
        async get() {
          const docs = Object.entries(store[name] || {})
            .filter(([, d]) => filters.every(({ f, v }) => d[f] === v))
            .map(([id, d]) => ({ id, data: () => structuredClone(d), ref: makeDocRef(id) }));
          return { empty: docs.length === 0, size: docs.length, docs };
        },
      });
      return {
        doc: (id?: string) => makeDocRef(id || `ai_${++seq}`),
        where: (f: string, _op: string, v: unknown) => makeQuery([{ f, v }]),
        get: () => makeQuery().get(),
      };
    },
  };
}

describe("MENTORA AI Engine, Grounded Recommendations & Optional Security (Firebase)", () => {
  const originalAiEnabled = process.env.MENTORA_AI_ENABLED;

  beforeEach(() => {
    mockAdminDb.current = createAiDb();
    mockSession.current = { configured: true, uid: null, email: null, emailVerified: true, profile: null };
    process.env.MENTORA_AI_ENABLED = "true";
  });

  afterEach(() => {
    process.env.MENTORA_AI_ENABLED = originalAiEnabled;
  });

  it("scoreAndRecommendTeachers uses ONLY approved DB teachers and never invents unverified teachers or budgets", () => {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const dow = new Date(`${tomorrow}T12:00:00Z`).getUTCDay();

    const results = scoreAndRecommendTeachers(
      {
        subject: "Calculus",
        academicLevel: "Undergraduate",
        preferredLanguage: "English",
        maxBudget: 60,
        preferredDate: tomorrow,
        learningGoals: "derivatives optimization",
      },
      [
        {
          id: "t-pending",
          headline: "Unverified Calculus Tutor",
          bio: "Teaches derivatives",
          primary_qualification: "B.Sc",
          years_experience: 10,
          hourly_rate: 25,
          rating_avg: 5.0,
          review_count: 50,
          languages: ["English"],
          teaching_mode: "online",
          teaching_methodology: "drills",
          verification_status: "pending",
          profiles: { full_name: "Pending Person" },
        },
        {
          id: "t-approved-fit",
          headline: "Calculus & Optimization Specialist",
          bio: "Specializes in derivatives and exam mastery.",
          primary_qualification: "Ph.D. Mathematics",
          years_experience: 8,
          hourly_rate: 45,
          rating_avg: 4.9,
          review_count: 14,
          languages: ["English", "Hindi"],
          teaching_mode: "online",
          teaching_methodology: "Step-by-step derivations",
          verification_status: "approved",
          profiles: { full_name: "Dr. Sarah Approved" },
        },
        {
          id: "t-expensive",
          headline: "Expensive Tutor",
          bio: "",
          primary_qualification: "M.Sc",
          years_experience: 4,
          hourly_rate: 120,
          rating_avg: 4.5,
          review_count: 5,
          languages: ["English"],
          teaching_mode: "online",
          teaching_methodology: "",
          verification_status: "approved",
          profiles: { full_name: "Too Expensive" },
        },
      ],
      [
        {
          teacher_id: "t-approved-fit",
          subject_id: "sub-calc",
          hourly_rate: 45,
          proficiency_level: "all_levels",
          subjects: { id: "sub-calc", name: "Calculus & Linear Algebra" },
        },
        {
          teacher_id: "t-expensive",
          subject_id: "sub-calc",
          hourly_rate: 120,
          proficiency_level: "all_levels",
          subjects: { id: "sub-calc", name: "Calculus & Linear Algebra" },
        },
      ],
      [
        {
          id: "av-1",
          teacher_id: "t-approved-fit",
          day_of_week: dow,
          specific_date: null,
          start_time: "14:00:00",
          end_time: "16:00:00",
          timezone: "UTC",
          is_recurring: true,
          is_blocked: false,
          slot_duration_minutes: 60,
        },
      ],
      []
    );

    expect(results).toHaveLength(1);
    expect(results[0].teacherId).toBe("t-approved-fit");
    expect(results[0].nextVerifiedSlotIso).toContain("14:00:00");
    expect(results[0].reasons.join(" ")).toContain("Ph.D. Mathematics");
    expect(results[0].reasons.join(" ")).toContain("4.9");
  });

  it("buildStructuredStudyPlan and guided chat generate structured multi-week plans without leaking secrets", () => {
    const target = new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10);
    const plan = buildStructuredStudyPlan({
      subject: "Linear Algebra",
      academicLevel: "Undergraduate",
      learningObjective: "Master eigenvalues and SVD",
      targetDate: target,
      hoursPerWeek: 8,
    });

    expect(plan.length).toBeGreaterThanOrEqual(2);
    expect(plan[0].tasks.length).toBeGreaterThan(0);
    expect(plan.every((m) => m.completed === false)).toBe(true);

    const qReply = buildGuidedAcademicChatReply("teacher_questions", "chain rule");
    expect(qReply).toContain("Questions to Ask Your Teacher");
  });

  it("AI routes require auth, respect optional AI toggle (503 when disabled), and enforce class ownership", async () => {
    // 1. Unauthenticated blocked across endpoints
    expect(
      (
        await recommendPost(
          new Request("http://localhost:3000/api/ai/recommend", {
            method: "POST",
            body: JSON.stringify({ subject: "Math" }),
          })
        )
      ).status
    ).toBe(401);
    expect((await chatGet(new Request("http://localhost:3000/api/ai/chat"))).status).toBe(401);

    // 2. When MENTORA_AI_ENABLED=false, AI returns graceful 503 with aiDisabled flag
    process.env.MENTORA_AI_ENABLED = "false";
    mockSession.current = { configured: true, uid: "stu-1", email: "s@x.com", emailVerified: true, profile: { id: "stu-1", role: "student" } };
    const disabledRes = await recommendPost(
      new Request("http://localhost:3000/api/ai/recommend", {
        method: "POST",
        body: JSON.stringify({ subject: "Physics" }),
      })
    );
    expect(disabledRes.status).toBe(503);
    const disabledJson = await disabledRes.json();
    expect(disabledJson.aiDisabled).toBe(true);

    // 3. Post-class route blocks accessing another student's class -> 403
    process.env.MENTORA_AI_ENABLED = "true";
    mockAdminDb.current = createAiDb({
      classes: { "cls-other": { id: "cls-other", student_id: "stu-other", booking_id: "b1", subject_id: "s1", title: "Private" } },
    });
    const forbiddenPostClass = await postClassPost(
      new Request("http://localhost:3000/api/ai/post-class", {
        method: "POST",
        body: JSON.stringify({ classId: "cls-other" }),
      })
    );
    expect(forbiddenPostClass.status).toBe(403);
  });

  it("AI Chat & Study Plan persist messages in Firestore, bookmark saved answers, clear unsaved history, and toggle milestones", async () => {
    const db = createAiDb();
    mockAdminDb.current = db;
    mockSession.current = { configured: true, uid: "stu-1", email: "s@x.com", emailVerified: true, profile: { id: "stu-1", role: "student" } };

    const chatRes = await chatPost(
      new Request("http://localhost:3000/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ message: "Explain Bayes theorem", intent: "explain" }),
      })
    );
    expect(chatRes.status).toBe(200);
    const chatJson = await chatRes.json();
    expect(chatJson.disclaimer).toContain("AI-generated");
    expect(chatJson.messages).toHaveLength(2);
    expect(JSON.stringify(chatJson)).not.toContain("GEMINI_API_KEY");

    const assistantMsgId = chatJson.messages[1].id;
    const saveRes = await chatPatch(
      new Request("http://localhost:3000/api/ai/chat", {
        method: "PATCH",
        body: JSON.stringify({ messageId: assistantMsgId, isSaved: true }),
      })
    );
    expect(saveRes.status).toBe(200);

    const clearRes = await chatDelete(new Request("http://localhost:3000/api/ai/chat", { method: "DELETE" }));
    expect(clearRes.status).toBe(200);
    // Saved assistant answer stays; unsaved user prompt removed
    expect(Object.keys(db.store.ai_chat_messages)).toEqual([assistantMsgId]);

    const planRes = await studyPlanPost(
      new Request("http://localhost:3000/api/ai/study-plan", {
        method: "POST",
        body: JSON.stringify({
          subject: "Physics",
          academicLevel: "High School",
          learningObjective: "Prepare for AP Mechanics",
          targetDate: "2026-12-30",
          hoursPerWeek: 5,
        }),
      })
    );
    expect(planRes.status).toBe(200);
    const planJson = await planRes.json();
    const planId = planJson.plan.id;
    const firstMsId = planJson.plan.plan_items[0].id;

    const patchPlanRes = await studyPlanPatch(
      new Request("http://localhost:3000/api/ai/study-plan", {
        method: "PATCH",
        body: JSON.stringify({ planId, milestoneId: firstMsId, completed: true }),
      })
    );
    expect(patchPlanRes.status).toBe(200);
    const updatedPlanJson = await patchPlanRes.json();
    expect(updatedPlanJson.plan.plan_items[0].completed).toBe(true);
  });

  it("teacher chat returns a lesson draft for plain-language requests and keeps answers available if saving fails", async () => {
    mockAdminDb.current = createAiDb();
    mockSession.current = {
      configured: true,
      uid: "teacher-1",
      email: "teacher@example.test",
      emailVerified: true,
      profile: { id: "teacher-1", role: "teacher" },
    };

    const chatRes = await chatPost(
      new Request("http://localhost:3000/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ message: "Plan a lesson for Python" }),
      })
    );
    expect(chatRes.status).toBe(200);
    const chatJson = await chatRes.json();
    expect(chatJson.messages[1].content).toContain("Lesson plan draft");
    expect(chatJson.messages[1].metadata.portalRole).toBe("teacher");
    expect(chatJson.persistenceWarning).toBe(false);

    const failingDb = createAiDb();
    const originalBatch = failingDb.batch.bind(failingDb);
    failingDb.batch = () => {
      const batch = originalBatch();
      return {
        ...batch,
        async commit() {
          throw Object.assign(new Error("test write failure"), { code: "permission-denied" });
        },
      };
    };
    mockAdminDb.current = failingDb;

    const degradedRes = await chatPost(
      new Request("http://localhost:3000/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ message: "Plan a lesson for Python" }),
      })
    );
    expect(degradedRes.status).toBe(200);
    const degradedJson = await degradedRes.json();
    expect(degradedJson.messages[1].content).toContain("Lesson plan draft");
    expect(degradedJson.persistenceWarning).toBe(true);
  });
});
