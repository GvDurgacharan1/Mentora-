"use client";

import React, { useState } from "react";
import { FileText, Trash2, Upload } from "lucide-react";
import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { deleteObject, ref, uploadBytes } from "firebase/storage";
import { getFirebaseDb, getFirebaseStorage } from "@/lib/firebase/client";
import { COLLECTIONS, STORAGE_BUCKETS } from "@/lib/firebase/collections";
import type { LearningMaterial, Subject } from "@/types/database";

export function TeacherMaterialsClient({
  teacherId,
  subjects,
  initialMaterials,
}: {
  teacherId: string;
  subjects: Subject[];
  initialMaterials: LearningMaterial[];
}) {
  const [materials, setMaterials] = useState<LearningMaterial[]>(initialMaterials);
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"enrolled_students" | "public" | "private">("enrolled_students");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !subjectId) return;
    const db = getFirebaseDb();
    const storage = getFirebaseStorage();
    if (!db || !storage) return;

    setLoading(true);
    setErr(null);

    try {
      const path = `${STORAGE_BUCKETS.LEARNING_MATERIALS_PREFIX}/${teacherId}/${Date.now()}_${file.name.replace(/\s+/g, "_")}`;
      await uploadBytes(ref(storage, path), file, { contentType: file.type || "application/octet-stream" });

      const matId = `mat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const subj = subjects.find((s) => s.id === subjectId);
      const docData: LearningMaterial = {
        id: matId,
        teacher_id: teacherId,
        subject_id: subjectId,
        booking_id: null,
        title: title.trim(),
        description: description.trim(),
        file_path: path,
        file_name: file.name,
        file_type: file.type || "application/pdf",
        file_size_bytes: file.size,
        visibility,
        download_count: 0,
        created_at: new Date().toISOString(),
        subjects: subj,
      };
      await setDoc(doc(db, COLLECTIONS.LEARNING_MATERIALS, matId), docData);
      setMaterials((prev) => [docData, ...prev]);
      setTitle("");
      setDescription("");
      setFile(null);
    } catch (upErr) {
      setErr(upErr instanceof Error ? upErr.message : "Upload failed");
    } finally {
      setLoading(false);
    }
  };

  const removeMaterial = async (item: LearningMaterial) => {
    const db = getFirebaseDb();
    const storage = getFirebaseStorage();
    if (!db) return;
    if (storage && item.file_path && !item.file_path.startsWith("http")) {
      const normPath = item.file_path.startsWith(`${STORAGE_BUCKETS.LEARNING_MATERIALS_PREFIX}/`)
        ? item.file_path
        : `${STORAGE_BUCKETS.LEARNING_MATERIALS_PREFIX}/${item.file_path}`;
      await deleteObject(ref(storage, normPath)).catch(() => {});
    }
    await deleteDoc(doc(db, COLLECTIONS.LEARNING_MATERIALS, item.id));
    setMaterials((prev) => prev.filter((m) => m.id !== item.id));
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={handleUpload} className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold">Upload Learning Material</h2>
        {err && <div className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{err}</div>}
        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Material Title (e.g., Week 2 Problem Set)" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
        <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Brief study notes..." className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
        <select value={visibility} onChange={(e) => setVisibility(e.target.value as typeof visibility)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
          <option value="enrolled_students">Enrolled Students Only</option>
          <option value="public">Public Sample</option>
          <option value="private">Private Draft</option>
        </select>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 p-4 text-xs font-semibold dark:border-slate-700">
          <Upload className="h-4 w-4 text-blue-600" />
          <span>{file ? file.name : "Choose PDF, DOCX, PPTX, ZIP, or image"}</span>
          <input required type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <button type="submit" disabled={loading || !file} className="w-full rounded-xl bg-blue-700 py-2.5 text-sm font-bold text-white disabled:opacity-60">
          {loading ? "Uploading..." : "Upload Material"}
        </button>
      </form>

      <div className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold">Uploaded Materials ({materials.length})</h2>
        {materials.length === 0 ? (
          <p className="text-sm text-slate-500">No files uploaded yet.</p>
        ) : (
          materials.map((m) => (
            <div key={m.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3.5 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <FileText className="h-5 w-5 text-blue-600" />
                <div>
                  <div className="text-sm font-bold">{m.title}</div>
                  <div className="text-xs text-slate-500">{m.subjects?.name} • {m.file_name}</div>
                </div>
              </div>
              <button type="button" onClick={() => removeMaterial(m)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
