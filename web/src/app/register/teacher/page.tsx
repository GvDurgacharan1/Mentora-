"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Award, CheckCircle2, FileText, Upload } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { validateTeacherRegistration } from "@/lib/auth/validation";

const SUBJECT_OPTIONS = [
  "Calculus & Linear Algebra",
  "Data Structures & Algorithms",
  "Full-Stack Web Engineering",
  "Quantum & Classical Physics",
  "Organic & Analytical Chemistry",
  "Academic Writing & Literature",
  "Macroeconomics & Econometrics",
  "Probability & Applied Statistics",
  "UI/UX Design & Product Systems",
  "Conversational Spanish & French",
];

export default function TeacherRegisterPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [qualification, setQualification] = useState("");
  const [institution, setInstitution] = useState("");
  const [yearsExperience, setYearsExperience] = useState("3");
  const [bio, setBio] = useState("");
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>(["Calculus & Linear Algebra"]);
  const [languages, setLanguages] = useState("English");
  const [hourlyRate, setHourlyRate] = useState("45");
  const [teachingMode, setTeachingMode] = useState<"online" | "in_person" | "hybrid">("online");
  const [availabilitySummary, setAvailabilitySummary] = useState("Mon-Fri 09:00-17:00 UTC");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [docFile, setDocFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  const toggleSubject = (name: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedLangs = languages
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const validationErr = validateTeacherRegistration({
      fullName,
      email,
      phone,
      password,
      qualification,
      yearsExperience: Number(yearsExperience),
      bio,
      subjects: selectedSubjects,
      languages: parsedLangs,
      hourlyRate: Number(hourlyRate),
      teachingMode,
      availabilitySummary,
    });
    if (validationErr) {
      setError(validationErr);
      return;
    }
    if (!docFile) {
      setError("Please upload a verification document (degree certificate, diploma, or teaching license).");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const form = new FormData();
      form.set("role", "teacher");
      form.set("fullName", fullName.trim());
      form.set("email", email.trim());
      form.set("phone", phone.trim());
      form.set("password", password);
      form.set("qualification", qualification.trim());
      form.set("institution", institution.trim() || "Accredited University");
      form.set("yearsExperience", yearsExperience);
      form.set("bio", bio.trim());
      form.set("subjects", JSON.stringify(selectedSubjects));
      form.set("languages", languages);
      form.set("hourlyRate", hourlyRate);
      form.set("teachingMode", teachingMode);
      form.set("availabilitySummary", availabilitySummary.trim());
      if (avatarFile) form.set("avatar", avatarFile);
      form.set("verificationDoc", docFile);

      const res = await fetch("/api/auth/register", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Teacher application failed");
      setDoneMessage(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit teacher application");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F7FF] dark:bg-[#070B14]">
      <Navbar />
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="rounded-3xl border border-blue-100 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300">
                <Award className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold">Teacher Onboarding Application</h1>
                <p className="text-xs text-slate-500">
                  New educators start with Pending Verification until an administrator approves credentials
                </p>
              </div>
            </div>
            <Link href="/register/student" className="text-xs font-bold text-blue-600 hover:underline">
              Student Signup →
            </Link>
          </div>

          {doneMessage ? (
            <div className="space-y-4 rounded-2xl bg-emerald-50 p-6 text-sm text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
              <div className="flex items-center gap-2 text-base font-bold">
                <CheckCircle2 className="h-5 w-5" /> Teacher Application Submitted (Pending Verification)
              </div>
              <p className="text-xs leading-relaxed">
                {doneMessage} Verify your email ({email}), then sign in to track your approval status under My Profile.
              </p>
              <Link href="/login" className="inline-block rounded-xl bg-purple-700 px-5 py-2.5 text-xs font-bold text-white">
                Go to Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
                  {error}
                </div>
              )}

              {/* Profile Avatar */}
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-blue-800 to-purple-600 text-lg font-bold text-white">
                  {avatarPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={avatarPreview} alt="Avatar preview" className="h-full w-full object-cover" />
                  ) : (
                    (fullName || "T").charAt(0).toUpperCase()
                  )}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                  <Upload className="h-4 w-4 text-purple-600" />
                  <span>{avatarFile ? avatarFile.name : "Upload Profile Photo (Optional)"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setAvatarFile(f);
                      setAvatarPreview(f ? URL.createObjectURL(f) : null);
                    }}
                  />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Full Name *</label>
                  <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Prof. Marcus Sterling" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Professional Email *</label>
                  <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="marcus@mentora.edu" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Phone Number *</label>
                  <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555 987 6543" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Password (min 8 chars) *</label>
                  <input required minLength={8} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Highest Qualification *</label>
                  <input required value={qualification} onChange={(e) => setQualification(e.target.value)} placeholder="Ph.D. Applied Mathematics" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Issuing Institution</label>
                  <input value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Oxford / MIT / University" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Teaching Experience (Years) *</label>
                  <input required type="number" min={0} max={70} value={yearsExperience} onChange={(e) => setYearsExperience(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Hourly / Session Price (₹ INR) *</label>
                  <input required type="number" min={5} max={500} value={hourlyRate} onChange={(e) => setHourlyRate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Languages (comma separated) *</label>
                  <input required value={languages} onChange={(e) => setLanguages(e.target.value)} placeholder="English, Spanish" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Teaching Mode *</label>
                  <select value={teachingMode} onChange={(e) => setTeachingMode(e.target.value as typeof teachingMode)} className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
                    <option value="online">Online Video Classroom</option>
                    <option value="in_person">In-Person Tutoring</option>
                    <option value="hybrid">Hybrid (Online & In-Person)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">Weekly Availability Summary *</label>
                <input required value={availabilitySummary} onChange={(e) => setAvailabilitySummary(e.target.value)} placeholder="Mon-Fri 09:00-17:00 UTC" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">Professional Biography (min 15 chars) *</label>
                <textarea required minLength={15} rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Describe your teaching methodology, academic background, and student outcomes..." className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold">Subjects You Teach (select at least one) *</label>
                <div className="flex flex-wrap gap-2">
                  {SUBJECT_OPTIONS.map((subj) => {
                    const selected = selectedSubjects.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => toggleSubject(subj)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          selected
                            ? "border-purple-600 bg-purple-600 text-white"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-purple-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold">Verification Document (Diploma / License PDF or Image) *</label>
                <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-purple-300 bg-purple-50/40 p-4 text-xs font-semibold text-purple-900 hover:bg-purple-50 dark:border-purple-800 dark:bg-purple-950/20 dark:text-purple-200">
                  <FileText className="h-5 w-5 text-purple-600" />
                  <span>{docFile ? docFile.name : "Select Verification Certificate (PDF, PNG, JPG)"}</span>
                  <input type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => setDocFile(e.target.files?.[0] ?? null)} />
                </label>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 py-3.5 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
              >
                {loading ? "Submitting Application & Documents..." : "Submit Teacher Application"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
