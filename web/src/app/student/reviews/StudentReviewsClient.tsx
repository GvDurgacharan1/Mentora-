"use client";

import React, { useState } from "react";
import { Star } from "lucide-react";
import type { Booking, Review } from "@/types/database";

export function StudentReviewsClient({
  studentId,
  completedBookings,
  initialReviews,
}: {
  studentId: string;
  completedBookings: Booking[];
  initialReviews: Review[];
}) {
  const [reviews, setReviews] = useState<Review[]>(initialReviews);
  const [bookingId, setBookingId] = useState(
    completedBookings.find((b) => !initialReviews.some((r) => r.booking_id === b.id))?.id ?? ""
  );
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const unreviewed = completedBookings.filter((b) => !reviews.some((r) => r.booking_id === b.id));

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = unreviewed.find((b) => b.id === bookingId);
    if (!target) return;

    setLoading(true);
    setMsg(null);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: target.id, rating, comment }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMsg(json.error || "Could not submit review");
      } else if (json.review) {
        setReviews((prev) => [json.review as Review, ...prev]);
        setComment("");
        setMsg("Review published! Thank you for sharing feedback.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-4 text-lg font-bold">Leave a Review</h2>
        {msg && <div className="mb-3 rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-700">{msg}</div>}
        {unreviewed.length === 0 ? (
          <p className="text-sm text-slate-500">All completed sessions have been reviewed.</p>
        ) : (
          <form onSubmit={submitReview} className="space-y-4">
            <select value={bookingId} onChange={(e) => setBookingId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
              {unreviewed.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.subjects?.name} — {b.teacher?.full_name} ({new Date(b.start_at).toLocaleDateString()})
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setRating(s)}
                  className={`flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold ${
                    rating === s ? "border-amber-400 bg-amber-50 text-amber-700" : "border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <Star className="h-3.5 w-3.5 fill-current" /> {s}
                </button>
              ))}
            </div>
            <textarea
              required
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="How was the teaching clarity, pacing, and support?"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button type="submit" disabled={loading} className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white">
              {loading ? "Submitting..." : "Publish Review"}
            </button>
          </form>
        )}
      </div>

      <div className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold">My Submitted Reviews ({reviews.length})</h2>
        {reviews.length === 0 ? (
          <p className="text-sm text-slate-500">You have not written any reviews yet.</p>
        ) : (
          reviews.map((r) => (
            <div key={r.id} className="rounded-xl border border-slate-100 p-4 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>{r.teacher?.full_name || "Educator"}</span>
                <span className="flex items-center gap-1 text-amber-600"><Star className="h-3.5 w-3.5 fill-current" /> {r.rating}/5</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">{r.comment}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
