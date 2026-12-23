"use client";

import React, { useMemo, useState } from "react";
import { Search, Star } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import type { Review } from "@/types/database";

export function AdminReviewsClient({ initialReviews }: { initialReviews: Review[] }) {
  const [reviews, setReviews] = useState(initialReviews);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "visible" | "hidden">("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const toggleHide = async (r: Review) => {
    setBusyId(r.id);
    setBanner(null);
    const res = await fetch("/api/admin/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "review_moderate",
        reviewId: r.id,
        isHidden: !r.is_hidden,
      }),
    });
    const data = await res.json();
    setBusyId(null);
    if (res.ok && data.review) {
      setReviews((prev) => prev.map((x) => (x.id === r.id ? { ...x, ...data.review } : x)));
      setBanner(data.review.is_hidden ? "Review hidden from public profiles." : "Review restored.");
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reviews.filter((r) => {
      if (filter === "visible" && r.is_hidden) return false;
      if (filter === "hidden" && !r.is_hidden) return false;
      if (q) {
        const text = `${r.student?.full_name || ""} ${r.teacher?.full_name || ""} ${r.comment}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [filter, query, reviews]);

  return (
    <div className="space-y-4">
      {banner && (
        <div className="rounded-xl bg-blue-50 px-4 py-3 text-sm font-medium text-blue-800 dark:bg-blue-950/60 dark:text-cyan-300">
          {banner}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by teacher, student, or review text..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="all">All Reviews ({reviews.length})</option>
          <option value="visible">Public / Visible</option>
          <option value="hidden">Hidden / Moderated</option>
        </select>
      </div>

      {filtered.map((r) => (
        <div
          key={r.id}
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
              <span>
                {r.student?.full_name || "Student"} → {r.teacher?.full_name || "Teacher"}
              </span>
              <span className="flex items-center gap-1 text-amber-600">
                <Star className="h-3.5 w-3.5 fill-current" /> {r.rating}
              </span>
              <StatusBadge status={r.is_hidden ? "suspended" : "active"} />
              {r.is_moderated && (
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] uppercase dark:bg-slate-800">
                  Moderated
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">{r.comment}</p>
            <div className="text-[11px] text-slate-400">
              {new Date(r.created_at).toLocaleString()}
            </div>
          </div>
          <button
            type="button"
            disabled={busyId === r.id}
            onClick={() => toggleHide(r)}
            className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {r.is_hidden ? "Restore Review" : "Hide Review"}
          </button>
        </div>
      ))}
    </div>
  );
}
