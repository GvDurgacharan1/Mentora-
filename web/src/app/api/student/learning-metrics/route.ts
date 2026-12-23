import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import { getStudentLearningMetrics } from "@/lib/student/learningMetrics";

export async function GET(request: Request) {
  const session = await getVerifiedServerSession(request);
  if (
    !session.uid ||
    !session.profile ||
    session.profile.id !== session.uid ||
    session.profile.status !== "active" ||
    session.profile.role !== "student"
  ) {
    return NextResponse.json({ error: "Active student sign-in is required" }, { status: 401 });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Learning metrics are unavailable" }, { status: 503 });

  try {
    const metrics = await getStudentLearningMetrics(db, session.uid);
    return NextResponse.json(metrics, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    console.error("[student/learning-metrics] load failed:", error);
    return NextResponse.json({ error: "Could not load verified learning activity" }, { status: 500 });
  }
}
