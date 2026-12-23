import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateBookings, hydrateReviews, listCollection } from "@/lib/firebase/serverStore";
import { StudentReviewsClient } from "./StudentReviewsClient";
import type { Booking, Review } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function StudentReviewsPage() {
  const profile = await requireRole(["student", "admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [rawBookings, rawReviews] = await Promise.all([
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [
        { field: "student_id", op: "==", value: profile.id },
        { field: "status", op: "==", value: "completed" },
      ],
    }),
    listCollection<Review>(db, COLLECTIONS.REVIEWS, {
      filters: [{ field: "student_id", op: "==", value: profile.id }],
      sortField: "created_at",
      sortDir: "desc",
    }),
  ]);

  const [completedBookings, initialReviews] = await Promise.all([
    hydrateBookings(db, rawBookings, { includeEvents: false }),
    hydrateReviews(db, rawReviews),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Teacher Reviews</h1>
        <p className="text-sm text-slate-500">Rate completed tutoring sessions to guide fellow learners.</p>
      </div>
      <StudentReviewsClient
        studentId={profile.id}
        completedBookings={completedBookings}
        initialReviews={initialReviews}
      />
    </div>
  );
}
