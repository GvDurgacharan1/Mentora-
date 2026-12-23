"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  GoogleAuthProvider,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
} from "firebase/auth";
import { BookOpen, CheckCircle2, Mail, Upload } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { getFirebaseAuth, syncFirebaseSessionCookie } from "@/lib/firebase/client";
import { validateStudentRegistration } from "@/lib/auth/validation";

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

export default function StudentRegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [school, setSchool] = useState("");
  const [course, setCourse] = useState("");
  const [gradeLevel, setGradeLevel] = useState("Undergraduate");
  const [academicYear, setAcademicYear] = useState("2nd Year");
  const [preferredSubjects, setPreferredSubjects] = useState<string[]>(["Calculus & Linear Algebra"]);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  const toggleSubject = (name: string) => {
    setPreferredSubjects((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setAvatarFile(file);
    if (file) {
      setAvatarPreview(URL.createObjectURL(file));
    } else {
      setAvatarPreview(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErr = validateStudentRegistration({
      fullName,
      email,
      phone,
      password,
      schoolOrInstitution: school,
      course,
      gradeLevel,
      academicYear,
      preferredSubjects,
    });
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const form = new FormData();
      form.set("role", "student");
      form.set("fullName", fullName.trim());
      form.set("email", email.trim());
      form.set("phone", phone.trim());
      form.set("password", password);
      form.set("schoolOrInstitution", school.trim());
      form.set("course", course.trim());
      form.set("gradeLevel", gradeLevel);
      form.set("academicYear", academicYear);
      form.set("preferredSubjects", JSON.stringify(preferredSubjects));
      if (avatarFile) form.set("avatar", avatarFile);

      const res = await fetch("/api/auth/register", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Registration failed");

      // Send Firebase email verification from client if Firebase Auth SDK is configured
      const auth = getFirebaseAuth();
      if (auth) {
        try {
          const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
          await sendEmailVerification(cred.user);
        } catch {
          // Non-fatal; link also returned from Admin SDK
        }
      }
      setDoneMessage(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete registration");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleStudentSignup = async () => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setError("Firebase Authentication is not configured.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      await syncFirebaseSessionCookie(cred.user);
      router.push("/student/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google Sign-In failed");
      setLoading(false);
    }
  };

  const resendVerification = async () => {
    const auth = getFirebaseAuth();
    if (!auth || !auth.currentUser) return;
    setResending(true);
    try {
      await sendEmailVerification(auth.currentUser);
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F7FF] dark:bg-[#070B14]">
      <Navbar />
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="rounded-3xl border border-blue-100 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-cyan-400">
                <BookOpen className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold">Student Registration</h1>
                <p className="text-xs text-slate-500">Complete your academic profile to connect with verified teachers</p>
              </div>
            </div>
            <Link href="/register/teacher" className="text-xs font-bold text-purple-600 hover:underline">
              Teacher Onboarding →
            </Link>
          </div>

          {doneMessage ? (
            <div className="space-y-4 rounded-2xl bg-emerald-50 p-6 text-sm text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
              <div className="flex items-center gap-2 text-base font-bold">
                <CheckCircle2 className="h-5 w-5" /> Account Created — Verify Your Email
              </div>
              <p className="text-xs leading-relaxed">
                {doneMessage} Check <strong>{email}</strong> for the Firebase verification link before signing in.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link href="/login" className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white">
                  Go to Login
                </Link>
                <button
                  type="button"
                  disabled={resending}
                  onClick={resendVerification}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 px-4 py-2 text-xs font-bold"
                >
                  <Mail className="h-3.5 w-3.5" />
                  {resending ? "Resending..." : "Resend Verification Email"}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-blue-700 to-cyan-500 text-lg font-bold text-white">
                  {avatarPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={avatarPreview} alt="Avatar preview" className="h-full w-full object-cover" />
                  ) : (
                    (fullName || "S").charAt(0).toUpperCase()
                  )}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                  <Upload className="h-4 w-4 text-blue-600" />
                  <span>{avatarFile ? avatarFile.name : "Upload Profile Image (Optional)"}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Full Name *</label>
                  <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Aarav Patel" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Email Address *</label>
                  <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="aarav@university.edu" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Phone Number *</label>
                  <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555 234 5678" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Password (min 8 chars) *</label>
                  <input required minLength={8} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">College / School *</label>
                  <input required value={school} onChange={(e) => setSchool(e.target.value)} placeholder="State Institute of Technology" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Course / Major *</label>
                  <input required value={course} onChange={(e) => setCourse(e.target.value)} placeholder="B.Sc. Computer Science" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Education Level *</label>
                  <select value={gradeLevel} onChange={(e) => setGradeLevel(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
                    <option>High School</option>
                    <option>Undergraduate</option>
                    <option>Graduate / Masters</option>
                    <option>Doctorate</option>
                    <option>Professional Certification</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Academic Year *</label>
                  <select value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
                    <option>1st Year</option>
                    <option>2nd Year</option>
                    <option>3rd Year</option>
                    <option>4th Year</option>
                    <option>Final / Thesis</option>
                    <option>Continuing Education</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold">Preferred Subjects (select at least one) *</label>
                <div className="flex flex-wrap gap-2">
                  {SUBJECT_OPTIONS.map((subj) => {
                    const selected = preferredSubjects.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => toggleSubject(subj)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          selected
                            ? "border-blue-600 bg-blue-600 text-white"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 py-3.5 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
              >
                {loading ? "Creating Student Account..." : "Create Student Account"}
              </button>

              <button
                type="button"
                onClick={handleGoogleStudentSignup}
                className="w-full rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Continue with Google
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
