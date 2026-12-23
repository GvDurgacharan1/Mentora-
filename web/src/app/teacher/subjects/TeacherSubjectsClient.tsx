"use client";

import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import type { Subject, TeacherSubject } from "@/types/database";

export function TeacherSubjectsClient({
  teacherId,
  allSubjects,
  initialTeacherSubjects,
}: {
  teacherId: string;
  allSubjects: Subject[];
  initialTeacherSubjects: TeacherSubject[];
}) {
  const [items, setItems] = useState<TeacherSubject[]>(initialTeacherSubjects);
  const [subjectId, setSubjectId] = useState(allSubjects[0]?.id ?? "");
  const [rate, setRate] = useState("45");
  const [level, setLevel] = useState<"beginner" | "intermediate" | "advanced" | "all_levels">("all_levels");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);

  const addSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const db = getFirebaseDb();
    if (!db || !subjectId) return;
    setLoading(true);
    try {
      const tsId = `${teacherId}_${subjectId}`;
      const subj = allSubjects.find((s) => s.id === subjectId);
      const tsDoc: TeacherSubject = {
        id: tsId,
        teacher_id: teacherId,
        subject_id: subjectId,
        hourly_rate: Number(rate) || 40,
        proficiency_level: level,
        description: description.trim(),
        is_active: true,
        subjects: subj,
      };
      await setDoc(doc(db, COLLECTIONS.TEACHER_SUBJECTS, tsId), tsDoc, { merge: true });
      setItems((prev) => [tsDoc, ...prev.filter((i) => i.subject_id !== subjectId)]);
      setDescription("");
    } finally {
      setLoading(false);
    }
  };

  const removeSubject = async (id: string) => {
    const db = getFirebaseDb();
    if (!db) return;
    await deleteDoc(doc(db, COLLECTIONS.TEACHER_SUBJECTS, id));
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={addSubject} className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold">Add / Update Teaching Subject</h2>
        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
          {allSubjects.map((s) => (
            <option key={s.id} value={s.id}>{s.name} ({s.category})</option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-3">
          <input type="number" min={5} value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Hourly Rate (₹)" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
          <select value={level} onChange={(e) => setLevel(e.target.value as typeof level)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
            <option value="all_levels">All Levels</option>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
        </div>
        <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Curriculum focus..." className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
        <button type="submit" disabled={loading} className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white">
          <Plus className="h-4 w-4" /> Save Subject & Rate
        </button>
      </form>

      <div className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold">My Active Subjects ({items.length})</h2>
        {items.length === 0 ? (
          <p className="text-sm text-slate-500">Add subjects so students can find you by academic specialty.</p>
        ) : (
          items.map((ts) => (
            <div key={ts.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3.5 dark:border-slate-800">
              <div>
                <div className="text-sm font-bold">{ts.subjects?.name}</div>
                <div className="text-xs text-slate-500">₹{Number(ts.hourly_rate).toFixed(2)}/hr • {(ts.proficiency_level || "all_levels").replace("_", " ")}</div>
              </div>
              <button type="button" onClick={() => removeSubject(ts.id)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
