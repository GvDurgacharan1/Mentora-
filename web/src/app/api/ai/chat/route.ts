import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { getDocById, listCollection } from "@/lib/firebase/serverStore";
import { getServerAiConfig } from "@/lib/env";
import {
  AI_ACADEMIC_DISCLAIMER,
  buildGuidedAcademicChatReply,
  buildGuidedTeacherChatReply,
  callServerAiModel,
} from "@/lib/ai/engine";
import type { AiChatMessage, StudentProfile, TeacherProfile } from "@/types/database";

function resolveTeacherIntent(intent: string, message: string): string {
  if (["lesson_plan", "practice_questions", "student_feedback", "class_prep"].includes(intent)) {
    return intent;
  }
  const text = `${intent} ${message}`.toLowerCase();
  if (/\b(lesson|teach|teaching|curriculum|lesson plan)\b/.test(text)) return "lesson_plan";
  if (/\b(quiz|practice question|worksheet|exercise)\b/.test(text)) return "practice_questions";
  if (/\b(feedback|review|comment on|student work)\b/.test(text)) return "student_feedback";
  if (/\b(class prep|prepare for class|session checklist|warm.?up)\b/.test(text)) return "class_prep";
  return intent;
}

export async function GET(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (session.profile?.role !== "student" && session.profile?.role !== "teacher") {
    return NextResponse.json({ error: "The AI assistant is available to student and teacher accounts." }, { status: 403 });
  }

  const aiConfig = getServerAiConfig();
  const messages = await listCollection<AiChatMessage>(db, COLLECTIONS.AI_CHAT_MESSAGES, {
    filters: [{ field: "user_id", op: "==", value: session.uid }],
    sortField: "created_at",
    sortDir: "asc",
    limit: 80,
  });

  return NextResponse.json({
    aiEnabled: aiConfig.enabled,
    hasExternalProvider: aiConfig.hasExternalProvider,
    disclaimer: AI_ACADEMIC_DISCLAIMER,
    messages,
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
  const role = session.profile?.role;
  if (role !== "student" && role !== "teacher") {
    return NextResponse.json({ error: "The AI assistant is available to student and teacher accounts." }, { status: 403 });
  }

  const aiConfig = getServerAiConfig();
  if (!aiConfig.enabled) {
    return NextResponse.json(
      { error: "MENTORA AI is disabled on this workspace.", aiDisabled: true },
      { status: 503 }
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid AI chat payload." }, { status: 400 });
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return NextResponse.json({ error: "Invalid AI chat payload." }, { status: 400 });
  }

  const body = payload as Record<string, unknown>;
  const cleanMsg = String(body.message || "").trim();
  const requestedIntent = String(body.intent || "general").slice(0, 48);
  const contextNotes = String(body.contextNotes || "");
  if (!cleanMsg) {
    return NextResponse.json({ error: "Message cannot be empty" }, { status: 400 });
  }
  if (cleanMsg.length > 1200) {
    return NextResponse.json({ error: "Messages must be 1,200 characters or fewer." }, { status: 400 });
  }
  const cleanIntent = role === "teacher" ? resolveTeacherIntent(requestedIntent, cleanMsg) : requestedIntent;

  try {
    const studentContext = role === "student"
      ? await getDocById<StudentProfile>(db, COLLECTIONS.STUDENT_PROFILES, session.uid).catch(() => null)
      : null;
    const teacherContext = role === "teacher"
      ? await getDocById<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, session.uid).catch(() => null)
      : null;
    const teacherSubjects = Array.isArray(teacherContext?.preferred_subjects)
      ? teacherContext.preferred_subjects.filter((subject): subject is string => typeof subject === "string").join(", ")
      : typeof teacherContext?.preferred_subjects === "string"
        ? teacherContext.preferred_subjects
        : "not specified";

    const systemPrompt = role === "student"
      ? [
          "You are MENTORA AI, a student learning and portal assistant.",
          "Help explain concepts, create practice, organize study, prepare questions for a tutor, and give accurate help navigating student bookings, classes, messages, and learning progress.",
          "Do not claim to be a human educator or give certainty about grading, exams, payments, or platform records you cannot see. Encourage the student to confirm important academic decisions with a verified MENTORA educator.",
          studentContext
            ? `Student learning context: level=${studentContext.grade_level || "General"}; course=${studentContext.course || "General"}; goals=${studentContext.learning_goals || "Learning"}.`
            : "",
        ].filter(Boolean).join("\n")
      : [
          "You are MENTORA AI, a private teaching assistant for a MENTORA educator.",
          "Help draft lesson plans, warm-ups, practice questions, class preparation checklists, recap outlines, and clear supportive feedback. Keep drafts practical and easy for a teacher to review.",
          "Never invent student records, achievements, grades, course requirements, or platform activity. Do not reveal private student information. Ask for anonymized context when needed. Label generated material as a draft and leave professional judgment with the teacher.",
          teacherContext
            ? `Teacher context: headline=${teacherContext.headline || "Educator"}; subjects=${teacherSubjects}; methodology=${teacherContext.teaching_methodology || "not specified"}.`
            : "",
        ].filter(Boolean).join("\n");

    const userPrompt = contextNotes
      ? `Intent: ${cleanIntent}\nContext notes:\n${String(contextNotes).slice(0, 3000)}\n\nRequest:\n${cleanMsg}`
      : `Intent: ${cleanIntent}\nRequest:\n${cleanMsg}`;

    const llmRes = await callServerAiModel(systemPrompt, userPrompt);
    const replyContent = llmRes.text || (role === "teacher"
      ? buildGuidedTeacherChatReply(cleanIntent, cleanMsg)
      : buildGuidedAcademicChatReply(cleanIntent, cleanMsg));
    const now = Date.now();

    const userRef = db.collection(COLLECTIONS.AI_CHAT_MESSAGES).doc();
    const asstRef = db.collection(COLLECTIONS.AI_CHAT_MESSAGES).doc();

    const userDoc: AiChatMessage = {
      id: userRef.id,
      user_id: session.uid,
      role: "user",
      mode: "assistant",
      content: cleanMsg,
      metadata: { intent: cleanIntent, portalRole: role },
      is_saved: false,
      created_at: new Date(now).toISOString(),
    };
    const asstDoc: AiChatMessage = {
      id: asstRef.id,
      user_id: session.uid,
      role: "assistant",
      mode: "assistant",
      content: replyContent,
      metadata: { intent: cleanIntent, portalRole: role, provider: llmRes.provider, isAiGenerated: true },
      is_saved: false,
      created_at: new Date(now + 5).toISOString(),
    };

    const batch = db.batch();
    batch.set(userRef, userDoc);
    batch.set(asstRef, asstDoc);
    let persistenceWarning = false;
    try {
      await batch.commit();
    } catch (error) {
      persistenceWarning = true;
      const errorCode = typeof error === "object" && error && "code" in error
        ? String((error as { code?: unknown }).code)
        : "unknown";
      console.error("MENTORA AI chat history could not be saved", { code: errorCode });
    }

    return NextResponse.json({
      ok: true,
      provider: llmRes.provider,
      disclaimer: AI_ACADEMIC_DISCLAIMER,
      persistenceWarning,
      messages: [userDoc, asstDoc],
    });
  } catch (error) {
    const errorCode = typeof error === "object" && error && "code" in error
      ? String((error as { code?: unknown }).code)
      : "unknown";
    console.error("MENTORA AI chat processing failed", { code: errorCode });
    return NextResponse.json({ error: "MENTORA AI could not complete that request. Please try again." }, { status: 500 });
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
    const { messageId, isSaved } = await request.json();
    if (!messageId || typeof isSaved !== "boolean") {
      return NextResponse.json({ error: "messageId and isSaved boolean required" }, { status: 400 });
    }

    const ref = db.collection(COLLECTIONS.AI_CHAT_MESSAGES).doc(String(messageId));
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.user_id !== session.uid) {
      return NextResponse.json({ error: "AI chat message not found" }, { status: 404 });
    }

    await ref.update({ is_saved: isSaved });
    return NextResponse.json({ ok: true, message: { id: snap.id, ...snap.data(), is_saved: isSaved } });
  } catch {
    return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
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

  const snap = await db
    .collection(COLLECTIONS.AI_CHAT_MESSAGES)
    .where("user_id", "==", session.uid)
    .where("is_saved", "==", false)
    .get();

  const batch = db.batch();
  snap.docs.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();

  return NextResponse.json({ ok: true, preservedSavedAnswers: true });
}
