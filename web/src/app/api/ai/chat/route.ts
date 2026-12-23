import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { getDocById, listCollection } from "@/lib/firebase/serverStore";
import { getServerAiConfig } from "@/lib/env";
import {
  AI_ACADEMIC_DISCLAIMER,
  buildGuidedAcademicChatReply,
  callServerAiModel,
} from "@/lib/ai/engine";
import type { AiChatMessage, StudentProfile } from "@/types/database";

export async function GET(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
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

  const aiConfig = getServerAiConfig();
  if (!aiConfig.enabled) {
    return NextResponse.json(
      { error: "MENTORA AI is disabled on this workspace.", aiDisabled: true },
      { status: 503 }
    );
  }

  try {
    const { message, intent = "general", contextNotes = "" } = await request.json();
    const cleanMsg = String(message || "").trim();
    if (!cleanMsg) {
      return NextResponse.json({ error: "Message cannot be empty" }, { status: 400 });
    }

    const sp = await getDocById<StudentProfile>(db, COLLECTIONS.STUDENT_PROFILES, session.uid);

    const systemPrompt = [
      "You are MENTORA AI, an optional educational study assistant for students on the MENTORA tutoring platform.",
      "Capabilities: explain complex concepts clearly, generate structured practice questions, summarize student notes/materials, prepare exam checklists, suggest study plans, and help formulate smart questions to ask their human educator.",
      "Rules: Never claim to be a certified human teacher; encourage students to confirm exam rules or graded coursework with a verified MENTORA educator; stay concise and structured.",
      sp
        ? `Student Academic Profile: Level=${sp.grade_level || "General"}, Course=${sp.course || "General"}, Goals=${sp.learning_goals || "Learning"}.`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const userPrompt = contextNotes
      ? `Intent: ${intent}\nContext Material/Notes:\n${String(contextNotes).slice(0, 3000)}\n\nStudent Question:\n${cleanMsg}`
      : `Intent: ${intent}\nStudent Request:\n${cleanMsg}`;

    const llmRes = await callServerAiModel(systemPrompt, userPrompt);
    const replyContent = llmRes.text || buildGuidedAcademicChatReply(intent, cleanMsg);
    const now = Date.now();

    const userRef = db.collection(COLLECTIONS.AI_CHAT_MESSAGES).doc();
    const asstRef = db.collection(COLLECTIONS.AI_CHAT_MESSAGES).doc();

    const userDoc: AiChatMessage = {
      id: userRef.id,
      user_id: session.uid,
      role: "user",
      mode: "assistant",
      content: cleanMsg,
      metadata: { intent },
      is_saved: false,
      created_at: new Date(now).toISOString(),
    };
    const asstDoc: AiChatMessage = {
      id: asstRef.id,
      user_id: session.uid,
      role: "assistant",
      mode: "assistant",
      content: replyContent,
      metadata: { intent, provider: llmRes.provider, isAiGenerated: true },
      is_saved: false,
      created_at: new Date(now + 5).toISOString(),
    };

    const batch = db.batch();
    batch.set(userRef, userDoc);
    batch.set(asstRef, asstDoc);
    await batch.commit();

    return NextResponse.json({
      ok: true,
      provider: llmRes.provider,
      disclaimer: AI_ACADEMIC_DISCLAIMER,
      messages: [userDoc, asstDoc],
    });
  } catch {
    return NextResponse.json({ error: "Invalid AI chat request" }, { status: 400 });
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
