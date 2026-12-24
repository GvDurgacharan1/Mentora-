"use client";

import React, { useState } from "react";
import { AlertTriangle, Award, CheckCircle2, RefreshCw, Save, Upload } from "lucide-react";
import { doc, setDoc, updateDoc } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { getFirebaseDb, getFirebaseStorage } from "@/lib/firebase/client";
import { COLLECTIONS, STORAGE_BUCKETS } from "@/lib/firebase/collections";
import { StatusBadge } from "@/components/StatusBadge";
import { computeProfileCompletion } from "@/lib/auth/validation";
import type { Profile, Qualification, TeacherProfile } from "@/types/database";

export function TeacherProfileClient({
  profile,
  teacherProfile,
  initialQualifications,
}: {
  profile: Profile;
  teacherProfile: TeacherProfile | null;
  initialQualifications: Qualification[];
}) {
  const [fullName, setFullName] = useState(profile.full_name || "");
  const [phone, setPhone] = useState(profile.phone || "");
  const [headline, setHeadline] = useState(teacherProfile?.headline || "");
  const [qualification, setQualification] = useState(teacherProfile?.primary_qualification || "");
  const [bio, setBio] = useState(teacherProfile?.bio || "");
  const [teachingMethodology, setTeachingMethodology] = useState(
    teacherProfile?.teaching_methodology || ""
  );
  const [yearsExp, setYearsExp] = useState(String(teacherProfile?.years_experience ?? 1));
  const [hourlyRate, setHourlyRate] = useState(String(teacherProfile?.hourly_rate ?? 40));
  const [languages, setLanguages] = useState((teacherProfile?.languages || ["English"]).join(", "));
  const [teachingMode, setTeachingMode] = useState<"online" | "in_person" | "hybrid">(
    teacherProfile?.teaching_mode || "online"
  );
  const [availabilitySummary, setAvailabilitySummary] = useState(
    teacherProfile?.availability_summary || ""
  );
  const [verificationStatus, setVerificationStatus] = useState(
    teacherProfile?.verification_status || "pending"
  );
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url || "");
  const [avatarUploading, setAvatarUploading] = useState(false);

  const [qualifications, setQualifications] = useState<Qualification[]>(initialQualifications);
  const [qualTitle, setQualTitle] = useState("");
  const [qualInst, setQualInst] = useState("");
  const [qualField, setQualField] = useState("");
  const [qualYear, setQualYear] = useState("2022");
  const [qualFile, setQualFile] = useState<File | null>(null);

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const handleAvatarUpload = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErr("Choose an image file for your profile photo.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErr("Profile photos must be 5 MB or smaller.");
      return;
    }
    const db = getFirebaseDb();
    const storage = getFirebaseStorage();
    if (!db || !storage) {
      setErr("Firebase Storage is not configured.");
      return;
    }
    setAvatarUploading(true);
    setErr(null);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${STORAGE_BUCKETS.AVATARS_PREFIX}/${profile.id}/avatar_${Date.now()}.${ext}`;
      await uploadBytes(ref(storage, path), file, { contentType: file.type });
      const url = await getDownloadURL(ref(storage, path));
      await updateDoc(doc(db, COLLECTIONS.PROFILES, profile.id), {
        avatar_url: url,
        updated_at: new Date().toISOString(),
      });
      setAvatarUrl(url);
      setMsg("Profile photo updated.");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Profile photo upload failed.");
    } finally {
      setAvatarUploading(false);
    }
  };

  const completion = computeProfileCompletion(
    { ...profile, full_name: fullName, phone },
    null,
    teacherProfile
      ? {
          ...teacherProfile,
          primary_qualification: qualification,
          headline,
          bio,
          hourly_rate: Number(hourlyRate) || 35,
          languages: languages.split(",").map((l) => l.trim()).filter(Boolean),
        }
      : null
  );

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const db = getFirebaseDb();
    if (!db) return;

    setSaving(true);
    setMsg(null);
    setErr(null);

    try {
      const now = new Date().toISOString();
      await updateDoc(doc(db, COLLECTIONS.PROFILES, profile.id), {
        full_name: fullName,
        phone,
        updated_at: now,
      });
      await updateDoc(doc(db, COLLECTIONS.TEACHER_PROFILES, profile.id), {
        headline,
        primary_qualification: qualification,
        bio,
        teaching_methodology: teachingMethodology,
        years_experience: Number(yearsExp) || 1,
        hourly_rate: Number(hourlyRate) || 35,
        languages: languages.split(",").map((l) => l.trim()).filter(Boolean),
        teaching_mode: teachingMode,
        availability_summary: availabilitySummary,
        profile_completed: completion.percent >= 80,
        updated_at: now,
      });
      setMsg("Educator profile updated.");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  const resubmitForVerification = async () => {
    setSaving(true);
    setErr(null);
    setMsg(null);
    const res = await fetch("/api/teacher/resubmit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ headline, bio, qualification }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || "Could not resubmit profile");
    } else {
      setVerificationStatus("pending");
      setMsg("Application resubmitted! Status is now Pending Verification for admin review.");
    }
    setSaving(false);
  };

  const addQualification = async (e: React.FormEvent) => {
    e.preventDefault();
    const db = getFirebaseDb();
    const storage = getFirebaseStorage();
    if (!db) return;

    setSaving(true);
    setMsg(null);
    setErr(null);
    let docPath: string | null = null;

    if (qualFile && storage) {
      const path = `${STORAGE_BUCKETS.TEACHER_DOCUMENTS_PREFIX}/${profile.id}/${Date.now()}_${qualFile.name.replace(/\s+/g, "_")}`;
      try {
        await uploadBytes(ref(storage, path), qualFile, {
          contentType: qualFile.type || "application/pdf",
        });
        docPath = path;
      } catch (upErr) {
        setErr(upErr instanceof Error ? upErr.message : "Document upload failed");
        setSaving(false);
        return;
      }
    }

    try {
      const qualId = `qual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const qualDoc: Qualification = {
        id: qualId,
        teacher_id: profile.id,
        title: qualTitle,
        institution: qualInst,
        field_of_study: qualField,
        year_obtained: Number(qualYear) || 2022,
        document_path: docPath,
        verification_status: "pending",
        reviewer_notes: null,
        created_at: new Date().toISOString(),
      };
      await setDoc(doc(db, COLLECTIONS.TEACHER_QUALIFICATIONS, qualId), qualDoc);
      setQualifications((prev) => [qualDoc, ...prev]);
      setQualTitle("");
      setQualInst("");
      setQualField("");
      setQualFile(null);
      setMsg("Qualification submitted for admin verification.");
    } catch (qErr) {
      setErr(qErr instanceof Error ? qErr.message : "Failed to save qualification");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {verificationStatus === "rejected" && (
        <div className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
          <div className="flex items-center gap-2 text-base font-bold">
            <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400" />
            Verification Rejected — Resubmission Required
          </div>
          <p className="text-sm">
            <strong>Admin Reason:</strong>{" "}
            {teacherProfile?.rejection_reason || teacherProfile?.verification_notes || "Please upload clearer academic verification documents and update your qualification details."}
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={resubmitForVerification}
            className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Resubmit Profile for Verification
          </button>
        </div>
      )}

      {/* Profile Completion Bar */}
      <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between text-sm font-bold">
          <span>Educator Profile Completion</span>
          <span className="text-blue-700 dark:text-cyan-400">{completion.percent}%</span>
        </div>
        <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-blue-600 to-purple-600 transition-all"
            style={{ width: `${completion.percent}%` }}
          />
        </div>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" /> {msg}
        </div>
      )}
      {err && <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{err}</div>}

      <form onSubmit={saveProfile} className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Professional Educator Profile</h2>
          <StatusBadge status={verificationStatus} />
        </div>
        <div className="flex items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-blue-700 to-purple-600 text-lg font-bold text-white">
            {avatarUrl ? <img src={avatarUrl} alt={fullName || "Profile photo"} className="h-full w-full object-cover" /> : (fullName || profile.email).charAt(0).toUpperCase()}
          </div>
          <label className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold dark:border-slate-700 ${avatarUploading ? "opacity-60" : "hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
            <Upload className="h-3.5 w-3.5" /> {avatarUploading ? "Uploading…" : "Upload Profile Photo"}
            <input type="file" accept="image/*" disabled={avatarUploading} className="hidden" onChange={(event) => void handleAvatarUpload(event.target.files?.[0])} />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold">Full Name</label>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Phone</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Headline</label>
            <input required value={headline} onChange={(e) => setHeadline(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Primary Qualification</label>
            <input value={qualification} onChange={(e) => setQualification(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Base Hourly Rate (₹ INR)</label>
            <input type="number" min={5} value={hourlyRate} onChange={(e) => setHourlyRate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Years Experience</label>
            <input type="number" min={0} value={yearsExp} onChange={(e) => setYearsExp(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Teaching Mode</label>
            <select value={teachingMode} onChange={(e) => setTeachingMode(e.target.value as typeof teachingMode)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950">
              <option value="online">Online Video Classroom</option>
              <option value="in_person">In-Person</option>
              <option value="hybrid">Hybrid</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Languages (comma separated)</label>
            <input value={languages} onChange={(e) => setLanguages(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold">Availability Summary</label>
          <input value={availabilitySummary} onChange={(e) => setAvailabilitySummary(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold">Professional Biography</label>
          <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold">Teaching Methodology</label>
          <textarea
            rows={3}
            value={teachingMethodology}
            onChange={(e) => setTeachingMethodology(e.target.value)}
            placeholder="Describe your lesson format, diagnostic assessments, and study plan approach..."
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
        <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white">
          <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save Educator Profile"}
        </button>
      </form>

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={addQualification} className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-purple-600" />
            <h2 className="text-lg font-bold">Submit Qualification for Verification</h2>
          </div>
          <input required value={qualTitle} onChange={(e) => setQualTitle(e.target.value)} placeholder="Degree or Certificate (e.g., M.Sc. Computer Science)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          <input required value={qualInst} onChange={(e) => setQualInst(e.target.value)} placeholder="University / Issuing Body" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          <div className="grid grid-cols-2 gap-3">
            <input value={qualField} onChange={(e) => setQualField(e.target.value)} placeholder="Field of Study" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
            <input type="number" value={qualYear} onChange={(e) => setQualYear(e.target.value)} placeholder="Year" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 p-3 text-xs font-semibold dark:border-slate-700">
            <Upload className="h-4 w-4 text-blue-600" />
            <span>{qualFile ? qualFile.name : "Upload Diploma / License PDF or Image"}</span>
            <input type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => setQualFile(e.target.files?.[0] ?? null)} />
          </label>
          <button type="submit" disabled={saving} className="w-full rounded-xl bg-purple-700 py-2.5 text-sm font-bold text-white">
            Submit Credential
          </button>
        </form>

        <div className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold">Submitted Credentials ({qualifications.length})</h2>
          {qualifications.length === 0 ? (
            <p className="text-sm text-slate-500">No credentials uploaded yet.</p>
          ) : (
            qualifications.map((q) => (
              <div key={q.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3.5 dark:border-slate-800">
                <div>
                  <div className="text-sm font-bold">{q.title}</div>
                  <div className="text-xs text-slate-500">{q.institution} • {q.year_obtained}</div>
                </div>
                <StatusBadge status={q.verification_status} />
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
