import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { hydrateTeachers, listCollection } from "@/lib/firebase/serverStore";
import { getServerAiConfig } from "@/lib/env";
import {
  AI_ACADEMIC_DISCLAIMER,
  callServerAiModel,
  scoreAndRecommendTeachers,
  type TeacherCandidateRow,
  type TeacherSubjectCandidate,
} from "@/lib/ai/engine";
import type { AvailabilitySlot, Booking, BookingStatus, TeacherProfile } from "@/types/database";

export async function POST(request: Request) {
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Firebase Admin SDK is not configured" }, { status: 503 });
  }

  const session = await getVerifiedServerSession(request);
  if (!session.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (session.profile?.role !== "student") {
    return NextResponse.json({ error: "Teacher recommendations are available in the student portal." }, { status: 403 });
  }

  const aiConfig = getServerAiConfig();
  if (!aiConfig.enabled) {
    return NextResponse.json(
      {
        error: "MENTORA AI is currently disabled. You can browse verified educators directly in Find Teachers.",
        aiDisabled: true,
      },
      { status: 503 }
    );
  }

  try {
    const body = await request.json();
    const {
      subject = "",
      academicLevel = "",
      learningGoals = "",
      preferredLanguage = "",
      preferredDate = "",
      maxBudget = null,
      minExperience = null,
    } = body;

    const [approvedTeachers, allAvailability, activeBookings] = await Promise.all([
      listCollection<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, {
        filters: [{ field: "verification_status", op: "==", value: "approved" }],
        sortField: "rating_avg",
        sortDir: "desc",
      }),
      listCollection<AvailabilitySlot>(db, COLLECTIONS.AVAILABILITY),
      listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
        filters: [{ field: "status", op: "in", value: ["pending", "confirmed", "rescheduled"] }],
      }),
    ]);

    const hydratedTeachers = await hydrateTeachers(db, approvedTeachers);

    const teacherCandidates: TeacherCandidateRow[] = hydratedTeachers.map((t) => ({
      id: t.id,
      headline: t.headline,
      bio: t.bio,
      primary_qualification: t.primary_qualification ?? "",
      years_experience: t.years_experience,
      hourly_rate: t.hourly_rate,
      rating_avg: t.rating_avg,
      review_count: t.review_count,
      languages: t.languages,
      teaching_mode: t.teaching_mode ?? "online",
      teaching_methodology: t.teaching_methodology ?? "",
      verification_status: t.verification_status,
      profiles: t.profiles
        ? { full_name: t.profiles.full_name, avatar_url: t.profiles.avatar_url }
        : undefined,
    }));

    const tsCandidates: TeacherSubjectCandidate[] = hydratedTeachers.flatMap((t) =>
      (t.teacher_subjects ?? []).map((ts) => ({
        teacher_id: t.id,
        subject_id: ts.subject_id,
        hourly_rate: ts.hourly_rate,
        proficiency_level: ts.proficiency_level,
        subjects: ts.subjects
          ? { id: ts.subjects.id, name: ts.subjects.name, category: ts.subjects.category }
          : undefined,
      }))
    );

    const busySlots = activeBookings.map((b) => ({
      teacher_id: b.teacher_id,
      start_at: b.start_at,
      end_at: b.end_at,
      status: b.status as BookingStatus,
    }));

    const recommendations = scoreAndRecommendTeachers(
      {
        subject: String(subject || ""),
        academicLevel: String(academicLevel || ""),
        learningGoals: String(learningGoals || ""),
        preferredLanguage: String(preferredLanguage || ""),
        preferredDate: String(preferredDate || ""),
        maxBudget: maxBudget ? Number(maxBudget) : null,
        minExperience: minExperience ? Number(minExperience) : null,
      },
      teacherCandidates,
      tsCandidates,
      allAvailability,
      busySlots
    ).slice(0, 6);

    let aiSummary =
      recommendations.length > 0
        ? `Ranked ${recommendations.length} database-verified educator(s) matching your criteria (${[
            subject && `Subject: ${subject}`,
            academicLevel && `Level: ${academicLevel}`,
            preferredLanguage && `Language: ${preferredLanguage}`,
            maxBudget && `Budget ≤ ₹${maxBudget}/hr`,
          ]
            .filter(Boolean)
            .join(" • ") || "All verified criteria"}).`
        : "No approved teachers matched every filter simultaneously. Try raising your budget or broadening subject/language filters.";

    let provider: "gemini" | "openai" | "guided" = "guided";

    if (recommendations.length > 0 && aiConfig.hasExternalProvider) {
      const factsJson = JSON.stringify(
        recommendations.map((r) => ({
          teacherName: r.teacherName,
          headline: r.headline,
          qualification: r.primaryQualification,
          yearsExperience: r.yearsExperience,
          ratingAvg: r.ratingAvg,
          reviewCount: r.reviewCount,
          hourlyRate: r.hourlyRate,
          languages: r.languages,
          nextVerifiedSlotIso: r.nextVerifiedSlotIso,
          reasons: r.reasons,
        }))
      );

      const aiRes = await callServerAiModel(
        "You are MENTORA AI Academic Advisor. Summarize why these database-verified teachers fit the student's request in 2-3 concise sentences. STRICT RULE: Cite ONLY numbers, ratings, qualifications, languages, and slots present in the JSON. Never invent or estimate missing credentials.",
        `Student Criteria: ${JSON.stringify({ subject, academicLevel, learningGoals, preferredLanguage, maxBudget })}\nVerified DB Candidates:\n${factsJson}`
      );
      if (aiRes.text) {
        aiSummary = aiRes.text;
        provider = aiRes.provider;
      }
    }

    return NextResponse.json({
      ok: true,
      provider,
      disclaimer: AI_ACADEMIC_DISCLAIMER,
      summary: aiSummary,
      recommendations,
    });
  } catch {
    return NextResponse.json({ error: "Invalid teacher recommendation query" }, { status: 400 });
  }
}
