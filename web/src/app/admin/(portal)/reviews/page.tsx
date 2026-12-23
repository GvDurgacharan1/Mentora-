import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateReviews, listCollection } from "@/lib/firebase/serverStore";
import { AdminReviewsClient } from "./AdminReviewsClient";
import type { Review } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AdminReviewsPage() {
  await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const rawReviews = await listCollection<Review>(db, COLLECTIONS.REVIEWS, {
    sortField: "created_at",
    sortDir: "desc",
  });
  const reviews = await hydrateReviews(db, rawReviews);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Review Moderation</h1>
        <p className="text-sm text-slate-500">Moderate student reviews and enforce community standards.</p>
      </div>
      <AdminReviewsClient initialReviews={reviews} />
    </div>
  );
}
