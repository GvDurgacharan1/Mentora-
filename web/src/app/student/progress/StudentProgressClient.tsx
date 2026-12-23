"use client";

import React, { useState } from "react";
import { ClipboardCheck, Download, FileText, Upload } from "lucide-react";
import { doc, setDoc } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { getFirebaseDb, getFirebaseStorage } from "@/lib/firebase/client";
import { COLLECTIONS, STORAGE_BUCKETS } from "@/lib/firebase/collections";
import { StatusBadge } from "@/components/StatusBadge";
import type { Assignment, LearningMaterial, Submission } from "@/types/database";

export function StudentProgressClient({
  studentId,
  materials,
  assignments,
  initialSubmissions,
}: {
  studentId: string;
  materials: LearningMaterial[];
  assignments: Assignment[];
  initialSubmissions: Submission[];
}) {
  const [submissions, setSubmissions] = useState<Submission[]>(initialSubmissions);
  const [activeAssignment, setActiveAssignment] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const downloadMaterial = async (material: LearningMaterial) => {
    if (material.file_path.startsWith("http://") || material.file_path.startsWith("https://")) {
      window.open(material.file_path, "_blank", "noopener,noreferrer");
      return;
    }
    const storage = getFirebaseStorage();
    if (!storage) return;
    const normPath = material.file_path.startsWith(`${STORAGE_BUCKETS.LEARNING_MATERIALS_PREFIX}/`)
      ? material.file_path
      : `${STORAGE_BUCKETS.LEARNING_MATERIALS_PREFIX}/${material.file_path}`;
    const url = await getDownloadURL(ref(storage, normPath));
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const submitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAssignment) return;
    const db = getFirebaseDb();
    const storage = getFirebaseStorage();
    if (!db) return;

    setLoading(true);
    setMsg(null);
    let attachmentPath: string | null = null;
    let attachmentName: string | null = null;

    if (file && storage) {
      const path = `${STORAGE_BUCKETS.ASSIGNMENT_SUBMISSIONS_PREFIX}/${studentId}/${activeAssignment}_${Date.now()}_${file.name.replace(/\s+/g, "_")}`;
      try {
        await uploadBytes(ref(storage, path), file, { contentType: file.type || "application/octet-stream" });
        attachmentPath = path;
        attachmentName = file.name;
      } catch (upErr) {
        setMsg(upErr instanceof Error ? upErr.message : "Upload failed");
        setLoading(false);
        return;
      }
    }

    try {
      const targetAssign = assignments.find((a) => a.id === activeAssignment);
      const subId = `sub_${activeAssignment}_${studentId}`;
      const now = new Date().toISOString();
      const subDoc: Submission & { teacher_id?: string } = {
        id: subId,
        assignment_id: activeAssignment,
        student_id: studentId,
        teacher_id: targetAssign?.teacher_id || "",
        content: answerText,
        attachment_path: attachmentPath,
        attachment_name: attachmentName,
        status: "submitted",
        score: null,
        feedback: "",
        submitted_at: now,
      };
      await setDoc(doc(db, COLLECTIONS.ASSIGNMENT_SUBMISSIONS, subId), subDoc, { merge: true });
      setSubmissions((prev) => [
        subDoc,
        ...prev.filter((s) => s.assignment_id !== activeAssignment),
      ]);
      setActiveAssignment(null);
      setAnswerText("");
      setFile(null);
      setMsg("Assignment submitted!");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Submission failed");
    }
    setLoading(false);
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          {msg}
        </div>
      )}

      {/* Assignments */}
      <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5 text-purple-600" />
          <h2 className="text-lg font-bold">Assignments & Submissions ({assignments.length})</h2>
        </div>
        {assignments.length === 0 ? (
          <p className="text-sm text-slate-500">No assignments published by your instructors yet.</p>
        ) : (
          <div className="space-y-3">
            {assignments.map((a) => {
              const sub = submissions.find((s) => s.assignment_id === a.id);
              return (
                <div key={a.id} className="rounded-xl border border-slate-100 p-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold">{a.title}</h3>
                      <p className="text-xs text-slate-500">
                        Due {new Date(a.due_at).toLocaleDateString()} • Max {a.max_score} pts
                      </p>
                    </div>
                    {sub ? <StatusBadge status={sub.status} /> : <StatusBadge status="pending" />}
                  </div>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{a.instructions}</p>
                  {sub?.score !== null && sub?.score !== undefined && (
                    <div className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                      Score: <strong>{sub.score}/{a.max_score}</strong> — {sub.feedback}
                    </div>
                  )}
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => setActiveAssignment(a.id)}
                      className="rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
                    >
                      {sub ? "Update Submission" : "Submit Work"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Learning Materials */}
      <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-2">
          <FileText className="h-5 w-5 text-blue-600" />
          <h2 className="text-lg font-bold">Learning Materials ({materials.length})</h2>
        </div>
        {materials.length === 0 ? (
          <p className="text-sm text-slate-500">No learning materials shared yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {materials.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-4 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold">{m.title}</div>
                  <div className="truncate text-xs text-slate-500">{m.description || m.file_name}</div>
                </div>
                <button
                  type="button"
                  onClick={() => downloadMaterial(m)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-cyan-300"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {activeAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form onSubmit={submitAssignment} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <h3 className="text-lg font-bold">Submit Assignment</h3>
            <textarea
              required
              rows={4}
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              placeholder="Write your notes or solution..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 p-3 text-xs font-semibold dark:border-slate-700">
              <Upload className="h-4 w-4 text-blue-600" />
              <span>{file ? file.name : "Attach PDF, ZIP, or image (optional)"}</span>
              <input type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setActiveAssignment(null)} className="rounded-xl px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={loading} className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white">
                {loading ? "Uploading..." : "Submit Assignment"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
