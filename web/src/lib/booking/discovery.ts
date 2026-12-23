import type {
  AvailabilitySlot,
  Qualification,
  Subject,
  TeacherProfile,
  TeacherSubject,
} from "@/types/database";
import { findNextAvailableDate, hasAvailableSlotOnDate, type BusySlot } from "./slots";

export interface TeacherCatalogItem extends TeacherProfile {
  teacher_subjects?: (TeacherSubject & { subjects?: Subject })[];
  availability?: AvailabilitySlot[];
  qualifications?: Pick<Qualification, "id" | "title" | "institution" | "year_obtained" | "verification_status">[];
}

export type TeacherSortOption =
  | "relevance"
  | "rating"
  | "price_asc"
  | "price_desc"
  | "experience";

export interface TeacherDiscoveryFilters {
  query?: string;
  subjectSlug?: string;
  qualification?: string;
  minExperience?: number;
  minRate?: number | null;
  maxRate?: number | null;
  language?: string;
  teachingMode?: "all" | "online" | "in_person" | "hybrid";
  minRating?: number;
  availableDate?: string;
  sortBy?: TeacherSortOption;
  nowMs?: number;
}

export function getTeacherQualificationText(teacher: TeacherCatalogItem): string {
  const verifiedTitles = (teacher.qualifications || []).map((q) => q.title).filter(Boolean);
  return [teacher.primary_qualification, ...verifiedTitles, teacher.headline]
    .filter(Boolean)
    .join(" ");
}

export function matchesQualificationFilter(teacher: TeacherCatalogItem, qualFilter?: string | null): boolean {
  const clean = (qualFilter || "").trim().toLowerCase();
  if (!clean || clean === "all") return true;
  const text = getTeacherQualificationText(teacher).toLowerCase();
  if (clean === "phd") {
    return text.includes("ph.d") || text.includes("phd") || text.includes("doctor");
  }
  if (clean === "masters") {
    return text.includes("master") || text.includes("m.sc") || text.includes("m.a") || text.includes("mba") || text.includes("m.ed");
  }
  if (clean === "bachelors") {
    return text.includes("bachelor") || text.includes("b.sc") || text.includes("b.a") || text.includes("b.ed") || text.includes("b.tech");
  }
  if (clean === "certified") {
    return text.includes("certif") || text.includes("licens") || text.includes("fellow") || (teacher.qualifications?.length ?? 0) > 0;
  }
  return text.includes(clean);
}

export function computeTeacherRelevanceScore(teacher: TeacherCatalogItem, query?: string | null): number {
  const q = (query || "").trim().toLowerCase();
  let score = Number(teacher.rating_avg || 0) * 10 + Math.min(teacher.review_count || 0, 50) * 0.2;
  if (teacher.is_featured) score += 8;
  if (!q) return score;

  const name = (teacher.profiles?.full_name || "").toLowerCase();
  const qual = getTeacherQualificationText(teacher).toLowerCase();
  const subj = (teacher.teacher_subjects || []).map((ts) => ts.subjects?.name?.toLowerCase() ?? "").join(" ");

  if (name.includes(q)) score += 40;
  if (subj.includes(q)) score += 30;
  if (qual.includes(q)) score += 20;
  if ((teacher.bio || "").toLowerCase().includes(q)) score += 10;
  return score;
}

export function filterAndSortTeachers(
  teachers: TeacherCatalogItem[],
  busySlotsByTeacher: Record<string, BusySlot[]>,
  filters: TeacherDiscoveryFilters
): TeacherCatalogItem[] {
  const q = (filters.query ?? "").trim().toLowerCase();
  const minExp = filters.minExperience ?? 0;
  const minRate = filters.minRate ?? null;
  const maxRate = filters.maxRate ?? null;
  const minRating = filters.minRating ?? 0;
  const mode = filters.teachingMode ?? "all";
  const lang = filters.language ?? "all";
  const nowMs = filters.nowMs ?? Date.now();

  const matched = teachers.filter((t) => {
    const name = t.profiles?.full_name?.toLowerCase() ?? "";
    const headline = (t.headline || "").toLowerCase();
    const bio = (t.bio || "").toLowerCase();
    const methodology = (t.teaching_methodology || "").toLowerCase();
    const qualText = getTeacherQualificationText(t).toLowerCase();
    const subjNames = (t.teacher_subjects || [])
      .map((ts) => `${ts.subjects?.name ?? ""} ${ts.subjects?.category ?? ""}`.toLowerCase())
      .join(" ");

    if (
      q &&
      !name.includes(q) &&
      !headline.includes(q) &&
      !bio.includes(q) &&
      !methodology.includes(q) &&
      !qualText.includes(q) &&
      !subjNames.includes(q)
    ) {
      return false;
    }

    if (filters.subjectSlug) {
      const hasSubject = (t.teacher_subjects || []).some((ts) => ts.subjects?.slug === filters.subjectSlug);
      if (!hasSubject) return false;
    }

    if (filters.qualification && !matchesQualificationFilter(t, filters.qualification)) {
      return false;
    }

    if (Number(t.years_experience || 0) < minExp) {
      return false;
    }

    const rate = Number(t.hourly_rate || 0);
    if (minRate !== null && !Number.isNaN(minRate) && rate < minRate) {
      return false;
    }
    if (maxRate !== null && !Number.isNaN(maxRate) && rate > maxRate) {
      return false;
    }

    if (Number(t.rating_avg || 0) < minRating) {
      return false;
    }

    if (lang !== "all" && !(t.languages || []).includes(lang)) {
      return false;
    }

    if (mode !== "all") {
      const tMode = t.teaching_mode || "online";
      if (tMode !== mode && tMode !== "hybrid") {
        return false;
      }
    }

    if (filters.availableDate) {
      const av = t.availability || [];
      const busy = busySlotsByTeacher[t.id] || [];
      if (!hasAvailableSlotOnDate(filters.availableDate, av, busy, 60, nowMs)) {
        return false;
      }
    }

    return true;
  });

  const sortBy = filters.sortBy ?? "relevance";
  return [...matched].sort((a, b) => {
    switch (sortBy) {
      case "rating":
        return Number(b.rating_avg) - Number(a.rating_avg) || Number(b.review_count) - Number(a.review_count);
      case "price_asc":
        return Number(a.hourly_rate) - Number(b.hourly_rate);
      case "price_desc":
        return Number(b.hourly_rate) - Number(a.hourly_rate);
      case "experience":
        return Number(b.years_experience) - Number(a.years_experience);
      default:
        return computeTeacherRelevanceScore(b, filters.query ?? "") - computeTeacherRelevanceScore(a, filters.query ?? "");
    }
  });
}

export function getTeacherAvailabilityLabel(
  teacher: TeacherCatalogItem,
  busySlots: BusySlot[],
  nowMs: number = Date.now()
): { label: string; isAvailableSoon: boolean } {
  const av = teacher.availability || [];
  if (av.filter((s) => !s.is_blocked).length === 0) {
    return { label: "Flexible / On request", isAvailableSoon: false };
  }
  const todayStr = new Date(nowMs).toISOString().slice(0, 10);
  if (hasAvailableSlotOnDate(todayStr, av, busySlots, 60, nowMs)) {
    return { label: "Available today", isAvailableSoon: true };
  }
  const nextDate = findNextAvailableDate(av, busySlots, todayStr, 14, 60, nowMs);
  if (nextDate) {
    return { label: `Next slot: ${nextDate}`, isAvailableSoon: true };
  }
  return { label: "Fully booked soon", isAvailableSoon: false };
}
