"use client";

import React, { useMemo, useState } from "react";
import { Archive, Edit3, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import type { Subject } from "@/types/database";

const PRESET_CATEGORIES = [
  "Mathematics",
  "Computer Science",
  "Science",
  "Languages & Humanities",
  "Business & Economics",
  "Design & Creative",
  "Test Prep",
];

export function AdminSubjectsClient({ initialSubjects }: { initialSubjects: Subject[] }) {
  const [subjects, setSubjects] = useState(initialSubjects);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [editingId, setEditingId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState("Mathematics");
  const [description, setDescription] = useState("");
  const [displayOrder, setDisplayOrder] = useState("0");
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const categories = useMemo(
    () => Array.from(new Set([...PRESET_CATEGORIES, ...subjects.map((s) => s.category)])).sort(),
    [subjects]
  );

  const filtered = useMemo(
    () =>
      categoryFilter === "all"
        ? subjects
        : subjects.filter((s) => s.category === categoryFilter),
    [categoryFilter, subjects]
  );

  const startEdit = (s: Subject) => {
    setEditingId(s.id);
    setName(s.name);
    setCategory(s.category);
    setDescription(s.description || "");
    setDisplayOrder(String(s.display_order ?? 0));
    setBanner(null);
  };

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setCategory("Mathematics");
    setDescription("");
    setDisplayOrder("0");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setBanner(null);

    if (editingId) {
      const res = await fetch("/api/admin/subjects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId,
          name,
          category,
          description,
          displayOrder: Number(displayOrder) || 0,
        }),
      });
      const data = await res.json();
      setLoading(false);
      if (!res.ok) {
        setBanner({ type: "err", text: data.error || "Could not update subject" });
        return;
      }
      setSubjects((prev) => prev.map((x) => (x.id === editingId ? (data.subject as Subject) : x)));
      setBanner({ type: "ok", text: `Updated "${data.subject.name}".` });
      resetForm();
    } else {
      const res = await fetch("/api/admin/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          category,
          description,
          displayOrder: Number(displayOrder) || 0,
        }),
      });
      const data = await res.json();
      setLoading(false);
      if (!res.ok) {
        setBanner({ type: "err", text: data.error || "Could not create subject" });
        return;
      }
      setSubjects((prev) => [...prev, data.subject as Subject]);
      setBanner({ type: "ok", text: `Created "${data.subject.name}".` });
      resetForm();
    }
  };

  const toggleArchive = async (s: Subject) => {
    setBanner(null);
    const res = await fetch("/api/admin/subjects", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: s.id, isActive: !s.is_active }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Could not update subject state" });
      return;
    }
    setSubjects((prev) => prev.map((x) => (x.id === s.id ? (data.subject as Subject) : x)));
    setBanner({
      type: "ok",
      text: data.subject.is_active ? `Restored "${s.name}".` : `Archived "${s.name}".`,
    });
  };

  const removeSubject = async (id: string) => {
    setBanner(null);
    const res = await fetch(`/api/admin/subjects?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Could not delete subject" });
      return;
    }
    setSubjects((prev) => prev.filter((x) => x.id !== id));
    if (editingId === id) resetForm();
    setBanner({ type: "ok", text: "Subject deleted." });
  };

  return (
    <div className="space-y-4">
      {banner && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium ${
            banner.type === "ok"
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              : "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
          }`}
        >
          {banner.text}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">
              {editingId ? "Edit Subject" : "Add Academic Subject"}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
              >
                <X className="h-3.5 w-3.5" /> Cancel Edit
              </button>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Subject Title
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Linear Algebra"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Category
              </label>
              <input
                required
                list="mentora-subject-categories"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Category"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <datalist id="mentora-subject-categories">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
                Display Order
              </label>
              <input
                type="number"
                value={displayOrder}
                onChange={(e) => setDisplayOrder(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-400">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Academic topics covered..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {editingId ? <Edit3 className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {loading ? "Saving..." : editingId ? "Save Changes" : "Create Subject"}
          </button>
        </form>

        <div className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">Subjects Catalog ({filtered.length})</h2>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2.5 max-h-[540px] overflow-y-auto">
            {filtered.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3.5 dark:border-slate-800"
              >
                <div className="flex-1 min-w-[200px]">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold">{s.name}</span>
                    <StatusBadge status={s.is_active ? "active" : "suspended"} />
                  </div>
                  <div className="text-xs font-medium text-blue-700 dark:text-cyan-400">
                    {s.category}
                  </div>
                  {s.description && (
                    <p className="mt-1 text-xs text-slate-500">{s.description}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => startEdit(s)}
                    title="Edit Subject"
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleArchive(s)}
                    title={s.is_active ? "Archive Subject" : "Restore Subject"}
                    className="rounded-lg border border-slate-200 p-1.5 text-amber-600 hover:bg-amber-50 dark:border-slate-700"
                  >
                    {s.is_active ? (
                      <Archive className="h-4 w-4" />
                    ) : (
                      <RotateCcw className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeSubject(s.id)}
                    title="Delete Subject"
                    className="rounded-lg p-1.5 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
