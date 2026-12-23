import type { Profile, StudentProfile, TeacherProfile, UserRole } from "@/types/database";

export interface StudentRegistrationInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  schoolOrInstitution: string;
  course: string;
  gradeLevel: string;
  academicYear: string;
  preferredSubjects: string[];
}

export interface TeacherRegistrationInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  qualification: string;
  yearsExperience: number;
  bio: string;
  subjects: string[];
  languages: string[];
  hourlyRate: number;
  teachingMode: "online" | "in_person" | "hybrid";
  availabilitySummary: string;
}

export function sanitizePublicRegistrationRole(requestedRole: unknown): "student" | "teacher" {
  const normalized = String(requestedRole ?? "").trim().toLowerCase();
  if (normalized === "admin") {
    throw new Error("Admin accounts cannot be publicly self-registered.");
  }
  return normalized === "teacher" ? "teacher" : "student";
}

export function normalizeUsername(username?: string | null): string {
  return String(username ?? "").trim().replace(/^@+/, "").toLowerCase();
}

export function validateUsername(username: string): string | null {
  const clean = normalizeUsername(username);
  if (!clean) return "Username is required.";
  if (clean.length > 64) {
    return "Username must be 64 characters or fewer.";
  }
  return null;
}

export function synthesizeTeacherUsernameEmail(username: string): string {
  const normalized = normalizeUsername(username);
  const safeSlug = normalized
    .replace(/[^a-z0-9._-]+/g, ".")
    .replace(/\.{2,}/g, ".")
    .replace(/^[._-]+|[._-]+$/g, "");
  if (safeSlug && safeSlug === normalized && !safeSlug.includes("..")) {
    return `${safeSlug}@teachers.mentora.local`;
  }
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16);
  const prefix = safeSlug || "teacher";
  return `${prefix}.${hex}@teachers.mentora.local`;
}

export interface AdminTeacherCreationInput {
  fullName: string;
  username?: string;
  email?: string;
  password: string;
  phone?: string;
  qualification?: string;
  headline?: string;
  bio?: string;
  hourlyRate?: number;
  yearsExperience?: number;
  teachingMode?: "online" | "in_person" | "hybrid";
  languages?: string[];
  subjects?: string[];
  autoApprove?: boolean;
}

export function validateAdminTeacherCreation(input: AdminTeacherCreationInput): string | null {
  if (!input.fullName?.trim()) return "Full name is required.";
  const cleanUsername = normalizeUsername(input.username || "");
  const cleanEmail = (input.email || "").trim().toLowerCase();
  if (!cleanUsername && !cleanEmail) {
    return "Provide a teacher username, an email address, or both.";
  }
  if (cleanUsername) {
    const usernameErr = validateUsername(cleanUsername);
    if (usernameErr) return usernameErr;
  }
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return "Please enter a valid email address.";
  }
  if (!input.password || input.password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (input.hourlyRate !== undefined && (Number.isNaN(input.hourlyRate) || input.hourlyRate < 5)) {
    return "Hourly rate must be at least ₹5.";
  }
  if (
    input.yearsExperience !== undefined &&
    (Number.isNaN(input.yearsExperience) || input.yearsExperience < 0 || input.yearsExperience > 70)
  ) {
    return "Teaching experience must be between 0 and 70 years.";
  }
  if (input.teachingMode && !["online", "in_person", "hybrid"].includes(input.teachingMode)) {
    return "Select a valid teaching mode.";
  }
  return null;
}

export function validateEmailAndPassword(email: string, password: string): string | null {
  const cleanEmail = email.trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return "Please enter a valid email address.";
  }
  if (!password || password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  return null;
}

export function validateStudentRegistration(input: StudentRegistrationInput): string | null {
  if (!input.fullName.trim()) return "Full name is required.";
  const authErr = validateEmailAndPassword(input.email, input.password);
  if (authErr) return authErr;
  if (!input.phone.trim()) return "Phone number is required.";
  if (!input.schoolOrInstitution.trim()) return "College or school name is required.";
  if (!input.course.trim()) return "Course / program is required.";
  if (!input.gradeLevel.trim()) return "Education level is required.";
  if (!input.academicYear.trim()) return "Academic year is required.";
  if (input.preferredSubjects.length === 0) return "Select at least one preferred subject.";
  return null;
}

export function validateTeacherRegistration(input: TeacherRegistrationInput): string | null {
  if (!input.fullName.trim()) return "Full name is required.";
  const authErr = validateEmailAndPassword(input.email, input.password);
  if (authErr) return authErr;
  if (!input.phone.trim()) return "Phone number is required.";
  if (!input.qualification.trim()) return "Qualification is required.";
  if (Number.isNaN(input.yearsExperience) || input.yearsExperience < 0 || input.yearsExperience > 70) {
    return "Teaching experience must be between 0 and 70 years.";
  }
  if (!input.bio.trim() || input.bio.trim().length < 15) {
    return "Professional biography must be at least 15 characters.";
  }
  if (input.subjects.length === 0) return "Select at least one teaching subject.";
  if (input.languages.length === 0) return "Enter at least one teaching language.";
  if (Number.isNaN(input.hourlyRate) || input.hourlyRate < 5) {
    return "Hourly rate must be at least ₹5.";
  }
  if (!["online", "in_person", "hybrid"].includes(input.teachingMode)) {
    return "Select a valid teaching mode.";
  }
  if (!input.availabilitySummary.trim()) return "Availability details are required.";
  return null;
}

export function computeProfileCompletion(
  profile: Profile,
  studentProfile?: StudentProfile | null,
  teacherProfile?: TeacherProfile | null
): { percent: number; missingFields: string[] } {
  const checks: Array<[string, boolean]> = [
    ["Full name", Boolean(profile.full_name?.trim())],
    ["Phone number", Boolean(profile.phone?.trim())],
    ["Profile image", Boolean(profile.avatar_url?.trim())],
  ];

  if (profile.role === "student") {
    checks.push(
      ["College / School", Boolean(studentProfile?.school_or_institution?.trim())],
      ["Course", Boolean(studentProfile?.course?.trim())],
      ["Education level", Boolean(studentProfile?.grade_level?.trim())],
      ["Academic year", Boolean(studentProfile?.academic_year?.trim())],
      ["Preferred subjects", Boolean(studentProfile?.preferred_subjects?.length)]
    );
  } else if (profile.role === "teacher") {
    checks.push(
      ["Qualification", Boolean(teacherProfile?.primary_qualification?.trim() || teacherProfile?.headline?.trim())],
      ["Biography", Boolean(teacherProfile?.bio?.trim())],
      ["Hourly rate", Number(teacherProfile?.hourly_rate ?? 0) >= 5],
      ["Languages", Boolean(teacherProfile?.languages?.length)]
    );
  }

  const missingFields = checks.filter(([, ok]) => !ok).map(([label]) => label);
  const completedCount = checks.length - missingFields.length;
  const percent = Math.round((completedCount / checks.length) * 100);
  return { percent, missingFields };
}

export function canRoleAccessRoute(role: UserRole, pathname: string): boolean {
  if (pathname.startsWith("/admin")) {
    return pathname === "/admin/login" || role === "admin";
  }
  if (pathname.startsWith("/teacher")) {
    return role === "teacher" || role === "admin";
  }
  if (pathname.startsWith("/student")) {
    return role === "student" || role === "admin";
  }
  return true;
}
