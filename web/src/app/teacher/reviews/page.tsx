import React from "react";
import { Star } from "lucide-react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateReviews, listCollection } from "@/lib/firebase/serverStore";
import { EmptyState } from "@/components/EmptyState";
import type { Review } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function TeacherReviewsPage() {
  const profile = await requireRole(["teacher", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const rawReviews = await listCollection<Review>(db, COLLECTIONS.REVIEWS, {
    filters: [{ field: "teacher_id", op: "==", value: profile.id }],
    sortField: "created_at",
    sortDir: "desc",
  });
  const reviews = await hydrateReviews(db, rawReviews);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Student Reviews</h1>
        <p className="text-sm text-slate-500">Feedback submitted by students after completed classes.</p>
      </div>
      {reviews.length === 0 ? (
        <EmptyState icon={Star} title="No reviews yet" description="Completed classes enable students to leave ratings and feedback." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {reviews.map((r) => (
            <div key={r.id} className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">{r.student?.full_name || "Student"}</span>
                <span className="flex items-center gap-1 text-xs font-bold text-amber-600"><Star className="h-3.5 w-3.5 fill-current" /> {r.rating}/5</span>
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{r.comment}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
