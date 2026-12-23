"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Award,
  BookOpen,
  Calendar,
  Filter,
  Globe2,
  Heart,
  Monitor,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { EmptyState } from "./EmptyState";
import {
  filterAndSortTeachers,
  getTeacherAvailabilityLabel,
  type TeacherCatalogItem,
  type TeacherSortOption,
} from "@/lib/booking/discovery";
import type { BusySlot } from "@/lib/booking/slots";
import type { Subject } from "@/types/database";

export type { TeacherCatalogItem } from "@/lib/booking/discovery";

const MODE_LABELS: Record<string, string> = {
  online: "Online",
  in_person: "In-person",
  hybrid: "Online & In-person",
};

export function TeacherExploreClient({
  teachers,
  subjects,
  busySlotsByTeacher = {},
  initialFavoriteIds = [],
  viewerId = null,
  viewerRole = null,
  initialSubjectSlug = "",
  initialQuery = "",
  basePath = "/teachers",
}: {
  teachers: TeacherCatalogItem[];
  subjects: Subject[];
  busySlotsByTeacher?: Record<string, BusySlot[]>;
  initialFavoriteIds?: string[];
  viewerId?: string | null;
  viewerRole?: string | null;
  initialSubjectSlug?: string;
  initialQuery?: string;
  basePath?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [subjectSlug, setSubjectSlug] = useState(initialSubjectSlug);
  const [qualification, setQualification] = useState("all");
  const [minExperience, setMinExperience] = useState("0");
  const [minRate, setMinRate] = useState("");
  const [maxRate, setMaxRate] = useState("");
  const [minRating, setMinRating] = useState("0");
  const [language, setLanguage] = useState("all");
  const [teachingMode, setTeachingMode] = useState<"all" | "online" | "in_person" | "hybrid">("all");
  const [availableDate, setAvailableDate] = useState("");
  const [sortBy, setSortBy] = useState<TeacherSortOption>("relevance");
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set(initialFavoriteIds));
  const [favPendingId, setFavPendingId] = useState<string | null>(null);

  const availableLanguages = useMemo(() => {
    const set = new Set<string>();
    teachers.forEach((t) => (t.languages || []).forEach((l) => set.add(l)));
    return Array.from(set).sort();
  }, [teachers]);

  const filtered = useMemo(
    () =>
      filterAndSortTeachers(teachers, busySlotsByTeacher, {
        query,
        subjectSlug,
        qualification,
        minExperience: Number(minExperience) || 0,
        minRate: minRate ? Number(minRate) : null,
        maxRate: maxRate ? Number(maxRate) : null,
        language,
        teachingMode,
        minRating: Number(minRating) || 0,
        availableDate: availableDate || undefined,
        sortBy,
      }),
    [
      teachers,
      busySlotsByTeacher,
      query,
      subjectSlug,
      qualification,
      minExperience,
      minRate,
      maxRate,
      language,
      teachingMode,
      minRating,
      availableDate,
      sortBy,
    ]
  );

  const resetFilters = () => {
    setQuery("");
    setSubjectSlug("");
    setQualification("all");
    setMinExperience("0");
    setMinRate("");
    setMaxRate("");
    setMinRating("0");
    setLanguage("all");
    setTeachingMode("all");
    setAvailableDate("");
    setSortBy("relevance");
  };

  const toggleFavorite = async (teacherId: string) => {
    if (!viewerId || viewerRole !== "student") {
      router.push(`/login?next=${encodeURIComponent(`${basePath}`)}`);
      return;
    }
    const db = getFirebaseDb();
    if (!db) return;

    setFavPendingId(teacherId);
    const favId = `${viewerId}_${teacherId}`;
    const favRef = doc(db, COLLECTIONS.FAVORITES, favId);
    const isFav = favorites.has(teacherId);
    if (isFav) {
      await deleteDoc(favRef);
      setFavorites((prev) => {
        const next = new Set(prev);
        next.delete(teacherId);
        return next;
      });
    } else {
      await setDoc(favRef, {
        id: favId,
        student_id: viewerId,
        teacher_id: teacherId,
        created_at: new Date().toISOString(),
      });
      setFavorites((prev) => new Set(prev).add(teacherId));
    }
    setFavPendingId(null);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Filter className="h-4 w-4 text-blue-600" />
            Find Your Ideal Verified Educator
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-950 dark:text-cyan-300">
              {filtered.length} matching
            </span>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-500">Sort:</label>
            <select
              aria-label="Sort teachers"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as TeacherSortOption)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="relevance">Relevance</option>
              <option value="rating">Highest Rating</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="experience">Most Experienced</option>
            </select>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        </div>

        {/* Row 1: Search, Subject, Qualification, Experience, Mode */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search teacher name, subject, qualification..."
              className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <select
            aria-label="Filter by subject"
            value={subjectSlug}
            onChange={(e) => setSubjectSlug(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by qualification"
            value={qualification}
            onChange={(e) => setQualification(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">All Qualifications</option>
            <option value="phd">Ph.D. / Doctorate</option>
            <option value="masters">Master&apos;s Degree</option>
            <option value="bachelors">Bachelor&apos;s Degree</option>
            <option value="certified">Certified / Licensed</option>
          </select>

          <select
            aria-label="Filter by experience"
            value={minExperience}
            onChange={(e) => setMinExperience(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="0">Any Experience</option>
            <option value="1">1+ Years</option>
            <option value="3">3+ Years</option>
            <option value="5">5+ Years</option>
            <option value="10">10+ Years</option>
          </select>

          <select
            aria-label="Filter by teaching mode"
            value={teachingMode}
            onChange={(e) => setTeachingMode(e.target.value as typeof teachingMode)}
            className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">Online &amp; In-person</option>
            <option value="online">Online Classroom</option>
            <option value="in_person">In-person</option>
            <option value="hybrid">Hybrid Only</option>
          </select>
        </div>

        {/* Row 2: Min/Max Price, Rating, Available Date, Language */}
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="number"
            min={0}
            value={minRate}
            onChange={(e) => setMinRate(e.target.value)}
            placeholder="Min $/hr"
            aria-label="Minimum hourly rate"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
          />
          <input
            type="number"
            min={1}
            value={maxRate}
            onChange={(e) => setMaxRate(e.target.value)}
            placeholder="Max $/hr"
            aria-label="Maximum hourly rate"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
          />
          <select
            aria-label="Filter by minimum rating"
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="0">Any Rating</option>
            <option value="4.5">4.5+ Stars</option>
            <option value="4">4.0+ Stars</option>
            <option value="3.5">3.5+ Stars</option>
          </select>
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-blue-600" />
            <input
              type="date"
              aria-label="Filter by available date"
              min={new Date().toISOString().slice(0, 10)}
              value={availableDate}
              onChange={(e) => setAvailableDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <select
            aria-label="Filter by language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">All Languages</option>
            {availableLanguages.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No teachers found"
          description="Try clearing date, price, or qualification filters to view all approved educators."
          action={
            <button
              type="button"
              onClick={resetFilters}
              className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800"
            >
              Reset All Filters
            </button>
          }
        />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((teacher) => {
            const busy = busySlotsByTeacher[teacher.id] || [];
            const availInfo = getTeacherAvailabilityLabel(teacher, busy);
            const hasAvailabilityRules = (teacher.availability || []).some((slot) => !slot.is_blocked);
            const canOpenBooking = availInfo.isAvailableSoon || !hasAvailabilityRules;
            const qualLabel =
              teacher.primary_qualification ||
              teacher.qualifications?.[0]?.title ||
              teacher.headline ||
              "Verified Educator";
            const isFav = favorites.has(teacher.id);
            const modeLabel = MODE_LABELS[teacher.teaching_mode || "online"] ?? "Online";

            return (
              <div
                key={teacher.id}
                className="flex flex-col justify-between rounded-3xl border border-blue-100 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-blue-800 to-purple-600 text-lg font-bold text-white shadow-sm">
                        {teacher.profiles?.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={teacher.profiles.avatar_url}
                            alt={teacher.profiles.full_name || "Educator"}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          (teacher.profiles?.full_name || "T").charAt(0).toUpperCase()
                        )}
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {teacher.profiles?.full_name || "Verified Educator"}
                        </h3>
                        <p className="flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Verified • {teacher.years_experience} yrs exp
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={favPendingId === teacher.id}
                      onClick={() => toggleFavorite(teacher.id)}
                      aria-label={isFav ? "Remove from favorites" : "Save teacher to favorites"}
                      className={`rounded-xl border p-2 transition ${
                        isFav
                          ? "border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-400"
                          : "border-slate-200 text-slate-400 hover:text-rose-500 dark:border-slate-700"
                      }`}
                    >
                      <Heart className={`h-4 w-4 ${isFav ? "fill-current" : ""}`} />
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <Award className="h-3.5 w-3.5 text-purple-600" />
                      {qualLabel}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-cyan-50 px-2.5 py-1 font-medium text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300">
                      <Monitor className="h-3.5 w-3.5" />
                      {modeLabel}
                    </span>
                  </div>

                  <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {teacher.bio || teacher.headline}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(teacher.teacher_subjects || []).slice(0, 4).map((ts) => (
                      <span
                        key={ts.id}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 dark:bg-blue-950 dark:text-cyan-300"
                      >
                        <BookOpen className="h-3 w-3" />
                        {ts.subjects?.name}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                      <Star className="h-4 w-4 fill-current" />
                      <span>{Number(teacher.rating_avg).toFixed(1)}</span>
                      <span className="text-slate-400">({teacher.review_count} reviews)</span>
                    </div>
                    <div className="text-right">
                      <span className="text-base font-extrabold text-blue-700 dark:text-cyan-400">
                        ₹{Number(teacher.hourly_rate).toFixed(0)}
                      </span>
                      <span className="text-[11px] text-slate-500"> / session</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                        availInfo.isAvailableSoon
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      {availInfo.label}
                    </span>
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Globe2 className="h-3 w-3" />
                      {(teacher.languages || ["English"]).slice(0, 2).join(", ")}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Link
                      href={`${basePath}/${teacher.id}`}
                      className="rounded-xl border border-blue-200 px-3 py-2 text-center text-xs font-semibold text-blue-700 transition hover:bg-blue-50 dark:border-slate-700 dark:text-cyan-300 dark:hover:bg-slate-800"
                    >
                      View Profile
                    </Link>
                    {canOpenBooking ? (
                      <Link
                        href={`${basePath}/${teacher.id}?book=1#book-session`}
                        className="rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 px-3 py-2 text-center text-xs font-semibold text-white transition hover:opacity-95"
                      >
                        Book Session
                      </Link>
                    ) : (
                      <span aria-disabled="true" className="cursor-not-allowed rounded-xl bg-slate-200 px-3 py-2 text-center text-xs font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        No open slots
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
