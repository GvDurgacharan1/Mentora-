"use client";

import React, { useState } from "react";
import { ClipboardList, Download, Plus } from "lucide-react";
import { doc, setDoc, updateDoc } from "firebase/firestore";
import { getDownloadURL, ref } from "firebase/storage";
import { getFirebaseDb, getFirebaseStorage } from "@/lib/firebase/client";
import { COLLECTIONS, STORAGE_BUCKETS } from "@/lib/firebase/collections";
import { StatusBadge } from "@/components/StatusBadge";
import type { Assignment, Subject, Submission } from "@/types/database";

export function TeacherAssignmentsClient({
  teacherId,
  subjects,
  initialAssignments,
  initialSubmissions,
}: {
  teacherId: string;
  subjects: Subject[];
  initialAssignments: Assignment[];
  initialSubmissions: (Submission & { student?: { full_name: string }; assignment?: { title: string } })[];
}) {
  const [assignments, setAssignments] = useState(initialAssignments);
  const [submissions, setSubmissions] = useState(initialSubmissions);
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10));
  const [maxScore, setMaxScore] = useState("100");
  const [loading, setLoading] = useState(false);

  const [gradingId, setGradingId] = useState<string | null>(null);
  const [score, setScore] = useState("90");
  const [feedback, setFeedback] = useState("");

  const createAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    const db = getFirebaseDb();
    if (!db || !subjectId) return;
    setLoading(true);

    try {
      const assignId = `assign_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const subj = subjects.find((s) => s.id === subjectId);
      const newAssign: Assignment = {
        id: assignId,
        teacher_id: teacherId,
        student_id: null,
        subject_id: subjectId,
        title: title.trim(),
        instructions: instructions.trim(),
        due_at: new Date(`${dueDate}T23:59:00.000Z`).toISOString(),
        max_score: Number(maxScore) || 100,
        status: "published",
        subjects: subj,
      };
      await setDoc(doc(db, COLLECTIONS.ASSIGNMENTS, assignId), newAssign);
      setAssignments((prev) => [newAssign, ...prev]);
      setTitle("");
      setInstructions("");
    } finally {
      setLoading(false);
    }
  };

  const gradeSubmission = async (subId: string) => {
    const db = getFirebaseDb();
    if (!db) return;
    const now = new Date().toISOString();
    const patch = {
      score: Number(score) || 0,
      feedback,
      status: "graded" as const,
      graded_by: teacherId,
      graded_at: now,
    };
    await updateDoc(doc(db, COLLECTIONS.ASSIGNMENT_SUBMISSIONS, subId), patch);
    setSubmissions((prev) => prev.map((s) => (s.id === subId ? { ...s, ...patch } : s)));
    setGradingId(null);
    setFeedback("");
  };

  const downloadSubmission = async (path: string) => {
    if (path.startsWith("http://") || path.startsWith("https://")) {
      window.open(path, "_blank", "noopener,noreferrer");
      return;
    }
    const storage = getFirebaseStorage();
    if (!storage) return;
    const normPath = path.startsWith(`${STORAGE_BUCKETS.ASSIGNMENT_SUBMISSIONS_PREFIX}/`)
      ? path
      : `${STORAGE_BUCKETS.ASSIGNMENT_SUBMISSIONS_PREFIX}/${path}`;
    const url = await getDownloadURL(ref(storage, normPath));
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={createAssignment} className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-purple-600" />
            <h2 className="text-lg font-bold">Publish Assignment</h2>
          </div>
          <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Assignment Title" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
          <textarea required rows={3} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Instructions & grading criteria..." className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
          <div className="grid grid-cols-2 gap-3">
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
            <input type="number" min={10} value={maxScore} onChange={(e) => setMaxScore(e.target.value)} placeholder="Max Score" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <button type="submit" disabled={loading} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white">
            <Plus className="h-4 w-4" /> Publish Assignment
          </button>
        </form>

        <div className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold">Published Assignments ({assignments.length})</h2>
          {assignments.length === 0 ? (
            <p className="text-sm text-slate-500">No assignments created yet.</p>
          ) : (
            assignments.map((a) => (
              <div key={a.id} className="rounded-xl border border-slate-100 p-3.5 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{a.title}</span>
                  <StatusBadge status={a.status} />
                </div>
                <div className="text-xs text-slate-500">
                  {a.subjects?.name} • Due {new Date(a.due_at).toLocaleDateString()} • {a.max_score} pts
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Student Submissions */}
      <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-4 text-lg font-bold">Student Submissions ({submissions.length})</h2>
        {submissions.length === 0 ? (
          <p className="text-sm text-slate-500">Student assignment submissions appear here for grading.</p>
        ) : (
          <div className="space-y-3">
            {submissions.map((s) => (
              <div key={s.id} className="rounded-xl border border-slate-100 p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold">
                      {s.student?.full_name || "Student"} — {s.assignment?.title || "Assignment"}
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{s.content}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={s.status} />
                    {s.attachment_path && (
                      <button
                        type="button"
                        onClick={() => downloadSubmission(s.attachment_path!)}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold"
                      >
                        <Download className="h-3.5 w-3.5" /> File
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setGradingId(s.id)}
                      className="rounded-lg bg-blue-700 px-3 py-1 text-xs font-bold text-white"
                    >
                      Grade
                    </button>
                  </div>
                </div>
                {gradingId === s.id && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <input type="number" value={score} onChange={(e) => setScore(e.target.value)} className="w-24 rounded-lg border px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" placeholder="Score" />
                    <input value={feedback} onChange={(e) => setFeedback(e.target.value)} className="flex-1 rounded-lg border px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950" placeholder="Constructive feedback..." />
                    <button type="button" onClick={() => gradeSubmission(s.id)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">Save Grade</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
