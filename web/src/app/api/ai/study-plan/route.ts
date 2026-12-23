import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { listCollection } from "@/lib/firebase/serverStore";
import { getServerAiConfig } from "@/lib/env";
import {
  AI_ACADEMIC_DISCLAIMER,
  buildStructuredStudyPlan,
  callServerAiModel,
  type StudyMilestoneItem,
} from "@/lib/ai/engine";
import type { AiStudyPlan } from "@/types/database";

export async function GET(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const plans = await listCollection<AiStudyPlan>(db, COLLECTIONS.AI_STUDY_PLANS, {
    filters: [{ field: "user_id", op: "==", value: session.uid }],
    sortField: "created_at",
    sortDir: "desc",
  });

  return NextResponse.json({ plans });
}

export async function POST(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const aiConfig = getServerAiConfig();
  if (!aiConfig.enabled) {
    return NextResponse.json(
      { error: "MENTORA AI is disabled on this workspace.", aiDisabled: true },
      { status: 503 }
    );
  }

  try {
    const {
      subject,
      academicLevel = "Undergraduate",
      learningObjective,
      targetDate,
      hoursPerWeek = 6,
    } = await request.json();

    if (!subject || !learningObjective || !targetDate) {
      return NextResponse.json(
        { error: "subject, learningObjective, and targetDate are required" },
        { status: 400 }
      );
    }

    const hrs = Math.min(60, Math.max(1, Number(hoursPerWeek) || 6));
    let planItems: StudyMilestoneItem[] = buildStructuredStudyPlan({
      subject: String(subject),
      academicLevel: String(academicLevel),
      learningObjective: String(learningObjective),
      targetDate: String(targetDate),
      hoursPerWeek: hrs,
    });
    let providerSource: "gemini" | "openai" | "guided" = "guided";

    if (aiConfig.hasExternalProvider) {
      const llmRes = await callServerAiModel(
        "Return ONLY valid JSON array of 3-6 weekly study plan objects matching: [{\"id\":\"ms-1\",\"weekLabel\":\"Week 1 (6 hrs/wk)\",\"title\":\"...\",\"description\":\"...\",\"tasks\":[\"...\"],\"completed\":false}]. No markdown fences.",
        `Subject: ${subject}\nLevel: ${academicLevel}\nObjective: ${learningObjective}\nTarget Date: ${targetDate}\nHours/Week: ${hrs}`
      );
      if (llmRes.text) {
        try {
          const cleaned = llmRes.text.replace(/^```json\s*|\s*```$/g, "").trim();
          const parsed = JSON.parse(cleaned);
          if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.title) {
            planItems = parsed.map((m, i) => ({
              id: String(m.id || `ms-${i + 1}`),
              weekLabel: String(m.weekLabel || `Week ${i + 1}`),
              title: String(m.title),
              description: String(m.description || ""),
              tasks: Array.isArray(m.tasks) ? m.tasks.map(String) : [],
              completed: false,
            }));
            providerSource = llmRes.provider;
          }
        } catch {
          // Keep structured study plan cleanly
        }
      }
    }

    const now = new Date().toISOString();
    const ref = db.collection(COLLECTIONS.AI_STUDY_PLANS).doc();
    const savedPlan: AiStudyPlan = {
      id: ref.id,
      user_id: session.uid,
      subject: String(subject).trim(),
      academic_level: String(academicLevel).trim(),
      learning_objective: String(learningObjective).trim(),
      target_date: String(targetDate).slice(0, 10),
      hours_per_week: hrs,
      plan_items: planItems,
      provider_source: providerSource,
      created_at: now,
      updated_at: now,
    };

    await ref.set(savedPlan);

    return NextResponse.json({
      ok: true,
      disclaimer: AI_ACADEMIC_DISCLAIMER,
      plan: savedPlan,
    });
  } catch {
    return NextResponse.json({ error: "Invalid study plan request" }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  try {
    const { planId, milestoneId, completed } = await request.json();
    const ref = db.collection(COLLECTIONS.AI_STUDY_PLANS).doc(String(planId));
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.user_id !== session.uid) {
      return NextResponse.json({ error: "Study plan not found" }, { status: 404 });
    }

    const plan = snap.data() as AiStudyPlan;
    const nextItems = (plan.plan_items ?? []).map((item) =>
      item.id === milestoneId ? { ...item, completed: Boolean(completed) } : item
    );

    const now = new Date().toISOString();
    await ref.update({ plan_items: nextItems, updated_at: now });

    return NextResponse.json({
      ok: true,
      plan: { ...plan, id: snap.id, plan_items: nextItems, updated_at: now },
    });
  } catch {
    return NextResponse.json({ error: "Invalid study plan update" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  const ref = db.collection(COLLECTIONS.AI_STUDY_PLANS).doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.user_id !== session.uid) {
    return NextResponse.json({ error: "Study plan not found" }, { status: 404 });
  }

  await ref.delete();
  return NextResponse.json({ ok: true });
}
