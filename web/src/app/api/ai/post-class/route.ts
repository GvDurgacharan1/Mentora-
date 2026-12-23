import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import {
  getDocById,
  getDocsMapByIds,
  hydrateClasses,
  listByFieldValues,
  listCollection,
} from "@/lib/firebase/serverStore";
import { getServerAiConfig } from "@/lib/env";
import {
  AI_ACADEMIC_DISCLAIMER,
  buildPostClassGuidedSupport,
  callServerAiModel,
} from "@/lib/ai/engine";
import type {
  AiLearningObjective,
  Booking,
  LearningMaterial,
  OnlineClass,
  Subject,
} from "@/types/database";

export async function GET(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const [rawClasses, bookings, objectives] = await Promise.all([
    listCollection<OnlineClass>(db, COLLECTIONS.CLASSES, {
      filters: [{ field: "student_id", op: "==", value: session.uid }],
      sortField: "scheduled_start",
      sortDir: "desc",
    }),
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [{ field: "student_id", op: "==", value: session.uid }],
    }),
    listCollection<AiLearningObjective>(db, COLLECTIONS.AI_LEARNING_OBJECTIVES, {
      filters: [{ field: "user_id", op: "==", value: session.uid }],
      sortField: "created_at",
      sortDir: "desc",
    }),
  ]);

  const enrolledTeacherIds = Array.from(new Set(
    bookings
      .filter((booking) => ["confirmed", "completed"].includes(booking.status))
      .map((booking) => booking.teacher_id)
  ));
  const rawMaterials = (await listByFieldValues<LearningMaterial>(
    db,
    COLLECTIONS.LEARNING_MATERIALS,
    "teacher_id",
    enrolledTeacherIds
  ))
    .filter((material) => material.visibility === "public" || material.visibility === "enrolled_students")
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 25);

  const [classes, subMap] = await Promise.all([
    hydrateClasses(db, rawClasses),
    getDocsMapByIds<Subject>(
      db,
      COLLECTIONS.SUBJECTS,
      rawMaterials.map((m) => m.subject_id)
    ),
  ]);

  const materials = rawMaterials.map((m) => ({
    ...m,
    subjects: subMap[m.subject_id],
  }));

  return NextResponse.json({
    classes,
    materials,
    objectives,
    disclaimer: AI_ACADEMIC_DISCLAIMER,
  });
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
    const { classId, materialIds = [], customNotes = "" } = await request.json();

    let sessionTitle = "Study Session Review";
    let verifiedTeacherNotes = "";
    let bookingId: string | null = null;

    if (classId) {
      const cls = await getDocById<OnlineClass>(db, COLLECTIONS.CLASSES, String(classId));
      if (!cls || cls.student_id !== session.uid) {
        return NextResponse.json({ error: "Forbidden: class access denied" }, { status: 403 });
      }
      const [bk, subj] = await Promise.all([
        getDocById<Booking>(db, COLLECTIONS.BOOKINGS, cls.booking_id),
        getDocById<Subject>(db, COLLECTIONS.SUBJECTS, cls.subject_id),
      ]);
      sessionTitle = `${subj?.name ? `${subj.name} — ` : ""}${cls.title}`;
      bookingId = cls.booking_id;
      verifiedTeacherNotes = [cls.session_summary, bk?.teacher_notes].filter(Boolean).join("\n").trim();
    }

    let selectedMaterials: Array<{ id: string; title: string; description: string }> = [];
    if (Array.isArray(materialIds) && materialIds.length > 0) {
      const matMap = await getDocsMapByIds<LearningMaterial>(
        db,
        COLLECTIONS.LEARNING_MATERIALS,
        materialIds.map(String)
      );
      selectedMaterials = Object.values(matMap).map((m) => ({
        id: m.id,
        title: m.title,
        description: m.description,
      }));
    }

    const combinedMaterialsSummary = [
      ...selectedMaterials.map((m) => `${m.title}: ${m.description}`),
      String(customNotes || "").trim(),
    ]
      .filter(Boolean)
      .join("\n");

    const guided = buildPostClassGuidedSupport({
      sessionTitle,
      teacherNotes: verifiedTeacherNotes || String(customNotes || ""),
      materials: selectedMaterials,
    });

    let summary = guided.summary;
    let revisionQuestions = guided.revisionQuestions;
    let objectiveTitles = guided.objectives;
    let provider: "gemini" | "openai" | "guided" = "guided";

    if (aiConfig.hasExternalProvider && (verifiedTeacherNotes || combinedMaterialsSummary)) {
      const aiRes = await callServerAiModel(
        "Return ONLY valid JSON: {\"summary\":\"...\",\"revisionQuestions\":[\"...\"],\"objectives\":[\"...\"]}. Ground outputs strictly in the verified teacher notes and materials provided. Do not invent facts outside the session notes.",
        `Session: ${sessionTitle}\nVerified Teacher Notes:\n${verifiedTeacherNotes || "None provided"}\nLearning Materials:\n${combinedMaterialsSummary || "None selected"}`
      );
      if (aiRes.text) {
        try {
          const parsed = JSON.parse(aiRes.text.replace(/^```json\s*|\s*```$/g, "").trim());
          if (parsed?.summary && Array.isArray(parsed?.revisionQuestions)) {
            summary = String(parsed.summary);
            revisionQuestions = parsed.revisionQuestions.map(String);
            if (Array.isArray(parsed.objectives) && parsed.objectives.length > 0) {
              objectiveTitles = parsed.objectives.map(String);
            }
            provider = aiRes.provider;
          }
        } catch {
          // Keep structured guided support cleanly
        }
      }
    }

    const now = new Date().toISOString();
    const savedObjectives: AiLearningObjective[] = [];
    if (objectiveTitles.length > 0) {
      const batch = db.batch();
      objectiveTitles.slice(0, 5).forEach((title) => {
        const ref = db.collection(COLLECTIONS.AI_LEARNING_OBJECTIVES).doc();
        const item: AiLearningObjective = {
          id: ref.id,
          user_id: session.uid!,
          booking_id: bookingId,
          class_id: classId ? String(classId) : null,
          title,
          source: verifiedTeacherNotes ? "teacher_notes" : "ai_extracted",
          is_completed: false,
          completed_at: null,
          created_at: now,
        };
        batch.set(ref, item);
        savedObjectives.push(item);
      });
      await batch.commit();
    }

    return NextResponse.json({
      ok: true,
      provider,
      disclaimer: AI_ACADEMIC_DISCLAIMER,
      sessionTitle,
      verifiedTeacherNotes: verifiedTeacherNotes || null,
      aiSummary: summary,
      revisionQuestions,
      createdObjectives: savedObjectives,
    });
  } catch {
    return NextResponse.json({ error: "Invalid post-class support request" }, { status: 400 });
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
    const { objectiveId, isCompleted, newTitle } = await request.json();
    const now = new Date().toISOString();

    if (typeof newTitle === "string" && newTitle.trim()) {
      const ref = db.collection(COLLECTIONS.AI_LEARNING_OBJECTIVES).doc();
      const obj: AiLearningObjective = {
        id: ref.id,
        user_id: session.uid,
        booking_id: null,
        class_id: null,
        title: newTitle.trim(),
        source: "custom",
        is_completed: false,
        completed_at: null,
        created_at: now,
      };
      await ref.set(obj);
      return NextResponse.json({ ok: true, objective: obj });
    }

    if (!objectiveId || typeof isCompleted !== "boolean") {
      return NextResponse.json(
        { error: "objectiveId and isCompleted boolean required" },
        { status: 400 }
      );
    }

    const ref = db.collection(COLLECTIONS.AI_LEARNING_OBJECTIVES).doc(String(objectiveId));
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.user_id !== session.uid) {
      return NextResponse.json({ error: "Learning objective not found" }, { status: 404 });
    }

    const completedAt = isCompleted ? now : null;
    await ref.update({ is_completed: isCompleted, completed_at: completedAt });

    return NextResponse.json({
      ok: true,
      objective: { id: snap.id, ...snap.data(), is_completed: isCompleted, completed_at: completedAt },
    });
  } catch {
    return NextResponse.json({ error: "Invalid objective update" }, { status: 400 });
  }
}
