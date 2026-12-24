"use client";

import React, { useState } from "react";
import { CheckCircle2, Save, Upload } from "lucide-react";
import { updatePassword } from "firebase/auth";
import { doc, setDoc, updateDoc } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { getFirebaseAuth, getFirebaseDb, getFirebaseStorage } from "@/lib/firebase/client";
import { COLLECTIONS, STORAGE_BUCKETS } from "@/lib/firebase/collections";
import { useTheme } from "@/components/ThemeProvider";
import { computeProfileCompletion } from "@/lib/auth/validation";
import { MfaSettingsCard } from "./MfaSettingsCard";
import type { Profile, StudentProfile } from "@/types/database";

export function ProfileSettingsClient({
  profile,
  studentProfile,
}: {
  profile: Profile;
  studentProfile?: StudentProfile | null;
}) {
  const { theme, setTheme } = useTheme();
  const [fullName, setFullName] = useState(profile.full_name || "");
  const [phone, setPhone] = useState(profile.phone || "");
  const [timezone, setTimezone] = useState(profile.timezone || "UTC");
  const [bio, setBio] = useState(profile.bio || "");
  const [gradeLevel, setGradeLevel] = useState(studentProfile?.grade_level || "Undergraduate");
  const [course, setCourse] = useState(studentProfile?.course || "");
  const [academicYear, setAcademicYear] = useState(studentProfile?.academic_year || "");
  const [preferredSubjects, setPreferredSubjects] = useState(
    (studentProfile?.preferred_subjects || []).join(", ")
  );
  const [goals, setGoals] = useState(studentProfile?.learning_goals || "");
  const [school, setSchool] = useState(studentProfile?.school_or_institution || "");
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url || "");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const completion = computeProfileCompletion(
    { ...profile, full_name: fullName, phone, avatar_url: avatarUrl },
    studentProfile
      ? {
          ...studentProfile,
          school_or_institution: school,
          course,
          grade_level: gradeLevel,
          academic_year: academicYear,
          preferred_subjects: preferredSubjects
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }
      : null
  );

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const input = e.currentTarget;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      setErr("Choose an image up to 5 MB.");
      e.target.value = "";
      return;
    }
    const db = getFirebaseDb();
    const storage = getFirebaseStorage();
    if (!db || !storage) {
      setErr("Firebase Storage/Firestore is not configured.");
      return;
    }

    setAvatarUploading(true);
    setErr(null);
    try {
      const ext = file.name.split(".").pop() || "png";
      const storageRef = ref(storage, `${STORAGE_BUCKETS.AVATARS_PREFIX}/${profile.id}/avatar_${Date.now()}.${ext}`);
      await uploadBytes(storageRef, file, { contentType: file.type || "image/png" });
      const url = await getDownloadURL(storageRef);
      setAvatarUrl(url);
      await updateDoc(doc(db, COLLECTIONS.PROFILES, profile.id), {
        avatar_url: url,
        updated_at: new Date().toISOString(),
      });
      setMsg("Avatar updated.");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Avatar upload failed.");
    } finally {
      setAvatarUploading(false);
      input.value = "";
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const db = getFirebaseDb();
    const auth = getFirebaseAuth();
    if (!db) {
      setErr("Firebase Firestore is not configured.");
      return;
    }

    setSaving(true);
    setMsg(null);
    setErr(null);

    try {
      const now = new Date().toISOString();
      await updateDoc(doc(db, COLLECTIONS.PROFILES, profile.id), {
        full_name: fullName,
        phone,
        timezone,
        bio,
        preferred_theme: theme,
        updated_at: now,
      });

      if (profile.role === "student") {
        const subjList = preferredSubjects
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        await setDoc(
          doc(db, COLLECTIONS.STUDENT_PROFILES, profile.id),
          {
            id: profile.id,
            grade_level: gradeLevel,
            course,
            academic_year: academicYear,
            preferred_subjects: subjList,
            learning_goals: goals,
            school_or_institution: school,
            profile_completed: completion.percent >= 80,
            updated_at: now,
          },
          { merge: true }
        );
      }

      if (newPassword.length >= 8 && auth?.currentUser) {
        await updatePassword(auth.currentUser, newPassword);
        setNewPassword("");
      }
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not save profile.");
      setSaving(false);
      return;
    }

    setMsg("Profile and settings saved.");
    setSaving(false);
  };

  return (
    <div className="max-w-3xl space-y-6">
      {/* Profile Completion Meter */}
      <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between text-sm font-bold">
          <span>Profile Completion</span>
          <span className="text-blue-700 dark:text-cyan-400">{completion.percent}%</span>
        </div>
        <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-500 transition-all"
            style={{ width: `${completion.percent}%` }}
          />
        </div>
        {completion.missingFields.length > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            Missing: {completion.missingFields.join(", ")}
          </p>
        )}
      </div>

      <form onSubmit={saveProfile} className="space-y-6">
        {msg && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            {msg}
          </div>
        )}
        {err && <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{err}</div>}

        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 text-lg font-bold">Account Information</h2>
          <div className="mb-5 flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-blue-700 to-purple-600 text-xl font-bold text-white">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUrl} alt={fullName} className="h-full w-full object-cover" />
              ) : (
                (fullName || profile.email).charAt(0).toUpperCase()
              )}
            </div>
            <label className={`inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold dark:border-slate-700 ${avatarUploading ? "cursor-wait opacity-60" : "cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
              <Upload className="h-3.5 w-3.5" />
              {avatarUploading ? "Uploading…" : "Upload Photo"}
              <input type="file" accept="image/*" disabled={avatarUploading} className="hidden" onChange={handleAvatarUpload} />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Full Name</label>
              <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Timezone</label>
              <input value={timezone} onChange={(e) => setTimezone(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Interface Theme</label>
              <div className="flex gap-2">
                <button type="button" onClick={() => setTheme("light")} className={`flex-1 rounded-xl border py-2 text-xs font-semibold ${theme === "light" ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 dark:border-slate-700"}`}>Light</button>
                <button type="button" onClick={() => setTheme("dark")} className={`flex-1 rounded-xl border py-2 text-xs font-semibold ${theme === "dark" ? "border-blue-600 bg-blue-950 text-cyan-300" : "border-slate-200 dark:border-slate-700"}`}>Dark</button>
              </div>
            </div>
          </div>

          <div className="mt-4">
            <label className="mb-1 block text-xs font-semibold">Bio</label>
            <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          </div>
        </div>

        {profile.role === "student" && (
          <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-4 text-lg font-bold">Student Academic Details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">College / School</label>
                <input value={school} onChange={(e) => setSchool(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Course / Major</label>
                <input value={course} onChange={(e) => setCourse(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Education Level</label>
                <input value={gradeLevel} onChange={(e) => setGradeLevel(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Academic Year</label>
                <input value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
              </div>
            </div>
            <div className="mt-4">
              <label className="mb-1 block text-xs font-semibold">Preferred Subjects (comma separated)</label>
              <input value={preferredSubjects} onChange={(e) => setPreferredSubjects(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <div className="mt-4">
              <label className="mb-1 block text-xs font-semibold">Learning Goals</label>
              <textarea rows={2} value={goals} onChange={(e) => setGoals(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-base font-bold">Change Password (Optional)</h2>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Leave blank to keep current password (min 8 chars)"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save Profile & Settings"}
        </button>
      </form>

      <MfaSettingsCard userId={profile.id} />
    </div>
  );
}
