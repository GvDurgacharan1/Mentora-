"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Mail,
  Plus,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";

export interface AdminTeacherRow {
  id: string;
  full_name: string;
  username: string | null;
  email: string;
  status: string;
  verification_status: string;
  hourly_rate: number;
  primary_qualification: string;
  headline: string;
  teaching_mode: string;
  languages: string[];
  rating_avg: number;
  total_reviews: number;
  subject_names?: string[];
  created_at: string;
}

interface SubjectOption {
  id: string;
  name: string;
}

interface CreatedCredentialsBanner {
  full_name: string;
  username: string | null;
  email: string;
  generated_email: boolean;
  password: string;
  verification_status: string;
}

function generateSecurePassword(length = 12): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$";
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function AdminTeachersClient({
  initialTeachers,
  availableSubjects,
}: {
  initialTeachers: AdminTeacherRow[];
  availableSubjects: SubjectOption[];
}) {
  const [teachers, setTeachers] = useState<AdminTeacherRow[]>(initialTeachers);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "approved" | "pending" | "rejected">("all");

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState("");
  const [qualification, setQualification] = useState("Certified Educator");
  const [headline, setHeadline] = useState("");
  const [hourlyRate, setHourlyRate] = useState("35");
  const [yearsExperience, setYearsExperience] = useState("3");
  const [teachingMode, setTeachingMode] = useState<"online" | "in_person" | "hybrid">("online");
  const [languagesText, setLanguagesText] = useState("English");
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [bio, setBio] = useState("");
  const [autoApprove, setAutoApprove] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdBanner, setCreatedBanner] = useState<CreatedCredentialsBanner | null>(null);
  const [copied, setCopied] = useState(false);

  const toggleSubject = (subjectId: string) => {
    setSelectedSubjectIds((prev) =>
      prev.includes(subjectId) ? prev.filter((id) => id !== subjectId) : [...prev, subjectId]
    );
  };

  const resetForm = () => {
    setFullName("");
    setUsername("");
    setEmail("");
    setPassword("");
    setPhone("");
    setQualification("Certified Educator");
    setHeadline("");
    setHourlyRate("35");
    setYearsExperience("3");
    setTeachingMode("online");
    setLanguagesText("English");
    setSelectedSubjectIds([]);
    setBio("");
    setAutoApprove(true);
    setFormError(null);
  };

  const handleCreateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    setCopied(false);

    try {
      const payload = {
        fullName,
        username: username.trim() || undefined,
        email: email.trim() || undefined,
        password,
        phone: phone.trim() || undefined,
        qualification: qualification.trim() || "Certified Educator",
        headline: headline.trim() || undefined,
        hourlyRate: Number(hourlyRate || 35),
        yearsExperience: Number(yearsExperience || 3),
        teachingMode,
        languages: languagesText
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        subjects: selectedSubjectIds,
        bio: bio.trim() || undefined,
        autoApprove,
      };

      const res = await fetch("/api/admin/teachers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        setFormError(data.error || "Could not create teacher portal.");
        setSubmitting(false);
        return;
      }

      const subjectNames = selectedSubjectIds
        .map((id) => availableSubjects.find((s) => s.id === id)?.name)
        .filter((n): n is string => Boolean(n));

      const created: AdminTeacherRow = {
        id: data.teacher.id,
        full_name: data.teacher.full_name,
        username: data.teacher.username ?? null,
        email: data.teacher.email,
        status: data.teacher.status,
        verification_status: data.teacher.verification_status,
        hourly_rate: data.teacher.hourly_rate,
        primary_qualification: data.teacher.primary_qualification,
        headline: data.teacher.headline,
        teaching_mode: data.teacher.teaching_mode,
        languages: data.teacher.languages || ["English"],
        rating_avg: 0,
        total_reviews: 0,
        subject_names: subjectNames,
        created_at: data.teacher.created_at,
      };

      setTeachers((prev) => [created, ...prev]);
      setCreatedBanner({
        full_name: data.teacher.full_name,
        username: data.teacher.username ?? null,
        email: data.teacher.email,
        generated_email: Boolean(data.teacher.generated_email),
        password,
        verification_status: data.teacher.verification_status,
      });
      resetForm();
      setShowCreateForm(false);
    } catch {
      setFormError("Network error while creating teacher portal.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdBanner || typeof navigator === "undefined" || !navigator.clipboard) return;
    const lines = [
      `MENTORA Teacher Portal Login`,
      `Name: ${createdBanner.full_name}`,
      createdBanner.username ? `Username: ${createdBanner.username}` : null,
      !createdBanner.generated_email ? `Email: ${createdBanner.email}` : null,
      `Password: ${createdBanner.password}`,
    ]
      .filter(Boolean)
      .join("\n");
    await navigator.clipboard.writeText(lines);
    setCopied(true);
  };

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers.filter((t) => {
      if (statusFilter !== "all" && t.verification_status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (t.full_name || "").toLowerCase().includes(q) ||
        (t.email || "").toLowerCase().includes(q) ||
        (t.username || "").toLowerCase().includes(q) ||
        (t.primary_qualification || "").toLowerCase().includes(q)
      );
    });
  }, [teachers, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            Teachers Directory
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Create teacher portals with username and/or email credentials and review active educators.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            {teachers.length} educators
          </span>
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-800"
          >
            {showCreateForm ? <X className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            {showCreateForm ? "Close Form" : "Create Teacher Portal"}
          </button>
        </div>
      </div>

      {createdBanner && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 dark:border-emerald-800 dark:bg-emerald-950/30">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <h2 className="text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                  Teacher portal provisioned for {createdBanner.full_name}
                </h2>
                <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-300">
                  Share these credentials with the educator. They can sign in on Web or Mobile using{" "}
                  {createdBanner.username && !createdBanner.generated_email
                    ? "either their username or email address."
                    : createdBanner.username
                      ? "their username and password."
                      : "their email address and password."}
                </p>
                <div className="mt-3 flex flex-wrap gap-3 text-xs">
                  {createdBanner.username && (
                    <span className="rounded-lg bg-white px-2.5 py-1.5 font-mono font-bold text-slate-800 shadow-sm dark:bg-slate-900 dark:text-slate-100">
                      Username: {createdBanner.username}
                    </span>
                  )}
                  <span className="rounded-lg bg-white px-2.5 py-1.5 font-mono font-bold text-slate-800 shadow-sm dark:bg-slate-900 dark:text-slate-100">
                    {createdBanner.generated_email ? "Auth Email" : "Email"}: {createdBanner.email}
                  </span>
                  <span className="rounded-lg bg-white px-2.5 py-1.5 font-mono font-bold text-slate-800 shadow-sm dark:bg-slate-900 dark:text-slate-100">
                    Password: {createdBanner.password}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyCredentials}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
              >
                <Copy className="h-3.5 w-3.5" />
                {copied ? "Copied" : "Copy Credentials"}
              </button>
              <button
                type="button"
                onClick={() => setCreatedBanner(null)}
                aria-label="Dismiss banner"
                className="rounded-lg p-1.5 text-emerald-800 hover:bg-emerald-200/60 dark:text-emerald-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {showCreateForm && (
        <form
          onSubmit={handleCreateTeacher}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Provision Teacher Portal
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Provide any username (letters, spaces, or symbols — numbers, dots, underscores, or hyphens are optional), an email address, or both alongside a password (8+ characters).
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
              <GraduationCap className="h-3.5 w-3.5" /> Role: Teacher
            </span>
          </div>

          {formError && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {formError}
            </div>
          )}

          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Dr. Ananya Rao"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Username (optional if email provided)
              </label>
              <div className="relative">
                <UserCheck className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. ananya or ananya rao"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email Address (optional if username provided)
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ananya@university.edu"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Initial Password *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPassword(generateSecurePassword());
                    setShowPassword(true);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline dark:text-blue-400"
                >
                  <Sparkles className="h-3 w-3" /> Generate
                </button>
              </div>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-10 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Primary Qualification
              </label>
              <input
                type="text"
                value={qualification}
                onChange={(e) => setQualification(e.target.value)}
                placeholder="M.Sc. Computer Science"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Hourly Rate (₹ INR)
              </label>
              <input
                type="number"
                min={5}
                max={1000}
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Teaching Mode
              </label>
              <select
                value={teachingMode}
                onChange={(e) =>
                  setTeachingMode(e.target.value as "online" | "in_person" | "hybrid")
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="online">Online</option>
                <option value="hybrid">Hybrid</option>
                <option value="in_person">In-Person</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Years Experience
              </label>
              <input
                type="number"
                min={0}
                max={70}
                value={yearsExperience}
                onChange={(e) => setYearsExperience(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Languages (comma separated)
              </label>
              <input
                type="text"
                value={languagesText}
                onChange={(e) => setLanguagesText(e.target.value)}
                placeholder="English, Hindi"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Portal Headline (optional)
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Linear Algebra & Calculus Mentor"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Phone Number (optional)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 555 010 2938"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          {availableSubjects.length > 0 && (
            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Assigned Subjects
              </label>
              <div className="flex flex-wrap gap-2">
                {availableSubjects.map((sub) => {
                  const selected = selectedSubjectIds.includes(sub.id);
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => toggleSubject(sub.id)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        selected
                          ? "bg-blue-700 text-white"
                          : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                      }`}
                    >
                      {sub.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-4">
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Educator Bio (optional)
            </label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Short teaching background and focus areas..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={autoApprove}
                onChange={(e) => setAutoApprove(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              Approve and activate teacher portal immediately
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Reset
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                {submitting ? "Creating Portal..." : "Create Teacher Account"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[260px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search teachers by name, @username, email, or qualification..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-600 dark:border-slate-800 dark:bg-slate-900"
          />
        </div>
        <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {(["all", "approved", "pending", "rejected"] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize transition ${
                statusFilter === status
                  ? "bg-blue-700 text-white"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950">
            <tr>
              <th className="px-4 py-3">Educator</th>
              <th className="px-4 py-3">Login Credentials</th>
              <th className="px-4 py-3">Qualification & Subjects</th>
              <th className="px-4 py-3">Rate</th>
              <th className="px-4 py-3">Rating</th>
              <th className="px-4 py-3">Verification</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredTeachers.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                  No matching educators found. Use &ldquo;Create Teacher Portal&rdquo; to provision one.
                </td>
              </tr>
            ) : (
              filteredTeachers.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <p className="font-bold text-slate-900 dark:text-white">{t.full_name}</p>
                    <p className="text-xs text-slate-500">{t.headline}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {t.username && (
                      <p className="font-mono font-bold text-blue-700 dark:text-blue-400">
                        @{t.username}
                      </p>
                    )}
                    <p className="text-slate-600 dark:text-slate-300">{t.email}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {t.primary_qualification || "—"}
                    </p>
                    {t.subject_names && t.subject_names.length > 0 && (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {t.subject_names.join(", ")}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 font-semibold">₹{t.hourly_rate}/hr</td>
                  <td className="px-4 py-3">
                    {Number(t.rating_avg || 0).toFixed(1)} ({t.total_reviews})
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-bold capitalize ${
                        t.verification_status === "approved"
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                          : t.verification_status === "pending"
                            ? "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                            : "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                      }`}
                    >
                      {t.verification_status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
