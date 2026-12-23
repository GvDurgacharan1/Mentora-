import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  getDocById,
  getDocsMapByIds,
  hydrateClasses,
  listCollection,
} from "@/lib/firebase/serverStore";
import { getServerAiConfig } from "@/lib/env";
import { AI_ACADEMIC_DISCLAIMER } from "@/lib/ai/engine";
import { MentoraAiClient } from "./MentoraAiClient";
import type {
  AiChatMessage,
  AiLearningObjective,
  AiStudyPlan,
  LearningMaterial,
  OnlineClass,
  StudentProfile,
  Subject,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentAiPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const spQuery = await searchParams;
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const aiCfg = getServerAiConfig();

  const [
    studentProfile,
    subjects,
    chatHistory,
    studyPlans,
    rawClasses,
    rawMaterials,
    objectives,
  ] = await Promise.all([
    getDocById<StudentProfile>(db, COLLECTIONS.STUDENT_PROFILES, profile.id),
    listCollection<Subject>(db, COLLECTIONS.SUBJECTS, {
      filters: [{ field: "is_active", op: "==", value: true }],
      sortField: "display_order",
      sortDir: "asc",
    }),
    listCollection<AiChatMessage>(db, COLLECTIONS.AI_CHAT_MESSAGES, {
      filters: [{ field: "user_id", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "asc",
      limit: 80,
    }),
    listCollection<AiStudyPlan>(db, COLLECTIONS.AI_STUDY_PLANS, {
      filters: [{ field: "user_id", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "desc",
    }),
    listCollection<OnlineClass>(db, COLLECTIONS.CLASSES, {
      filters: [{ field: "student_id", op: "==", value: profile.id }],
      sortField: "scheduled_start",
      sortDir: "desc",
    }),
    listCollection<LearningMaterial>(db, COLLECTIONS.LEARNING_MATERIALS, {
      sortField: "created_at",
      sortDir: "desc",
      limit: 20,
    }),
    listCollection<AiLearningObjective>(db, COLLECTIONS.AI_LEARNING_OBJECTIVES, {
      filters: [{ field: "user_id", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "desc",
    }),
  ]);

  const [classes, subMap] = await Promise.all([
    hydrateClasses(db, rawClasses),
    getDocsMapByIds<Subject>(
      db,
      COLLECTIONS.SUBJECTS,
      rawMaterials.map((m) => m.subject_id)
    ),
  ]);
  const materials = rawMaterials.map((m) => ({ ...m, subjects: subMap[m.subject_id] }));

  const initialTab =
    spQuery.tab && ["chat", "recommend", "study-plan", "post-class"].includes(spQuery.tab)
      ? (spQuery.tab as "chat" | "recommend" | "study-plan" | "post-class")
      : "chat";

  return (
    <div className="space-y-6">
      <MentoraAiClient
        initialTab={initialTab}
        aiEnabled={aiCfg.enabled}
        hasExternalProvider={aiCfg.hasExternalProvider}
        disclaimer={AI_ACADEMIC_DISCLAIMER}
        studentProfile={studentProfile}
        subjects={subjects}
        initialMessages={chatHistory}
        initialPlans={studyPlans}
        classes={classes as unknown[]}
        materials={materials as unknown[]}
        initialObjectives={objectives}
      />
    </div>
  );
}
