"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Search } from "lucide-react";
import type { Subject } from "@/types/database";

export function HeroSearchBar({ subjects }: { subjects: Subject[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [subjectSlug, setSubjectSlug] = useState("");

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (subjectSlug) params.set("subject", subjectSlug);
    const qs = params.toString();
    router.push(qs ? `/teachers?${qs}` : "/teachers");
  };

  return (
    <form
      onSubmit={handleSearch}
      className="flex flex-col gap-2 rounded-2xl border border-white/20 bg-white/95 p-2 text-slate-900 shadow-xl backdrop-blur-md sm:flex-row sm:items-center dark:bg-slate-900/95 dark:text-white"
    >
      <div className="relative flex flex-1 items-center">
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search teacher name, calculus, algorithms..."
          aria-label="Search teachers or subjects"
          className="w-full rounded-xl bg-transparent py-2.5 pl-9 pr-3 text-sm outline-none placeholder:text-slate-400"
        />
      </div>

      <div className="relative flex items-center border-t border-slate-100 pt-2 sm:border-l sm:border-t-0 sm:pl-2 sm:pt-0 dark:border-slate-800">
        <BookOpen className="pointer-events-none absolute left-3 h-4 w-4 text-blue-600 sm:left-4 dark:text-cyan-400" />
        <select
          value={subjectSlug}
          onChange={(e) => setSubjectSlug(e.target.value)}
          aria-label="Filter by subject"
          className="w-full rounded-xl bg-transparent py-2.5 pl-9 pr-6 text-sm font-medium outline-none sm:w-44"
        >
          <option value="" className="text-slate-900">
            All Subjects
          </option>
          {subjects.map((s) => (
            <option key={s.id} value={s.slug} className="text-slate-900">
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <button
        type="submit"
        className="rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:opacity-95"
      >
        Search Teachers
      </button>
    </form>
  );
}
