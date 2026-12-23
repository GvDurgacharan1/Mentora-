"use client";

import React, { useState } from "react";
import { Eye, EyeOff, FileText, Megaphone, Plus, Trash2 } from "lucide-react";

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  target_role: string;
  is_published: boolean;
  published_at: string;
}

interface CmsContent {
  hero_badge: string;
  hero_title: string;
  hero_subtitle: string;
  featured_notice: string;
  faq_items: Array<{ q: string; a: string }>;
}

export function AdminContentClient({
  initialAnnouncements,
  initialCms,
}: {
  adminId?: string;
  initialAnnouncements: AnnouncementRow[];
  initialCms: CmsContent;
}) {
  const [items, setItems] = useState(initialAnnouncements);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [targetRole, setTargetRole] = useState<"all" | "student" | "teacher">("all");
  const [loading, setLoading] = useState(false);

  const [cms, setCms] = useState<CmsContent>(initialCms);
  const [newFaqQ, setNewFaqQ] = useState("");
  const [newFaqA, setNewFaqA] = useState("");
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setBanner(null);
    const res = await fetch("/api/admin/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "announcement_create",
        title,
        body,
        targetRole,
        isPublished: true,
      }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Could not publish announcement" });
      return;
    }
    setItems((prev) => [data.announcement as AnnouncementRow, ...prev]);
    setTitle("");
    setBody("");
    setBanner({ type: "ok", text: "Platform announcement published." });
  };

  const togglePublished = async (a: AnnouncementRow) => {
    const res = await fetch("/api/admin/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "announcement_update",
        id: a.id,
        isPublished: !a.is_published,
      }),
    });
    const data = await res.json();
    if (res.ok && data.announcement) {
      setItems((prev) => prev.map((x) => (x.id === a.id ? (data.announcement as AnnouncementRow) : x)));
    }
  };

  const remove = async (id: string) => {
    const res = await fetch("/api/admin/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "announcement_delete", id }),
    });
    if (res.ok) {
      setItems((prev) => prev.filter((a) => a.id !== id));
    }
  };

  const saveCms = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setBanner(null);
    const res = await fetch("/api/admin/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "setting_update",
        key: "cms_homepage_content",
        value: cms,
        description: "Public homepage hero copy, featured platform notice banner, and FAQ items.",
      }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Could not save CMS content" });
      return;
    }
    setBanner({ type: "ok", text: "Saved CMS homepage copy and FAQ items." });
  };

  const addFaq = () => {
    if (!newFaqQ.trim() || !newFaqA.trim()) return;
    setCms((prev) => ({
      ...prev,
      faq_items: [...(prev.faq_items || []), { q: newFaqQ.trim(), a: newFaqA.trim() }],
    }));
    setNewFaqQ("");
    setNewFaqA("");
  };

  return (
    <div className="space-y-6">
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

      {/* Announcements Section */}
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={publish}
          className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-blue-600" />
            <h2 className="text-lg font-bold">Send Platform Announcement</h2>
          </div>
          <select
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value as typeof targetRole)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">All Users (Students &amp; Teachers)</option>
            <option value="student">Students Only</option>
            <option value="teacher">Teachers Only</option>
          </select>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Announcement Title"
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <textarea
            required
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Announcement message..."
            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {loading ? "Publishing..." : "Publish Announcement"}
          </button>
        </form>

        <div className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold">Platform Announcements ({items.length})</h2>
          {items.map((a) => (
            <div
              key={a.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 p-4 dark:border-slate-800"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold">{a.title}</span>
                  <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-700 dark:bg-slate-800 dark:text-cyan-300">
                    {a.target_role}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{a.body}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => togglePublished(a)}
                  title={a.is_published ? "Hide announcement" : "Show announcement"}
                  className="text-slate-500 hover:text-blue-600"
                >
                  {a.is_published ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => remove(a.id)}
                  className="text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Portal Copy & FAQ CMS Editor */}
      <form
        onSubmit={saveCms}
        className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <FileText className="h-5 w-5 text-purple-600" /> Landing Copy &amp; FAQ Content Management
          </h2>
          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 px-4 py-2 text-xs font-bold text-white"
          >
            Save CMS Content
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-500">Hero Badge</label>
            <input
              value={cms.hero_badge || ""}
              onChange={(e) => setCms((p) => ({ ...p, hero_badge: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-500">Hero Title</label>
            <input
              value={cms.hero_title || ""}
              onChange={(e) => setCms((p) => ({ ...p, hero_title: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-500">Hero Subtitle</label>
          <textarea
            rows={2}
            value={cms.hero_subtitle || ""}
            onChange={(e) => setCms((p) => ({ ...p, hero_subtitle: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-500">Featured Banner Notice</label>
          <input
            value={cms.featured_notice || ""}
            onChange={(e) => setCms((p) => ({ ...p, featured_notice: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="text-xs font-bold text-slate-600 dark:text-slate-400">
            Managed FAQ Entries ({(cms.faq_items || []).length})
          </div>
          {(cms.faq_items || []).map((faq, idx) => (
            <div
              key={`${faq.q}-${idx}`}
              className="flex items-start justify-between gap-2 rounded-xl bg-[#F0F7FF] p-3 text-xs dark:bg-slate-950"
            >
              <div>
                <div className="font-bold">{faq.q}</div>
                <div className="text-slate-600 dark:text-slate-400">{faq.a}</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setCms((p) => ({
                    ...p,
                    faq_items: p.faq_items.filter((_, i) => i !== idx),
                  }))
                }
                className="text-slate-400 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2 pt-1">
            <input
              value={newFaqQ}
              onChange={(e) => setNewFaqQ(e.target.value)}
              placeholder="New FAQ question..."
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              value={newFaqA}
              onChange={(e) => setNewFaqA(e.target.value)}
              placeholder="FAQ answer..."
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="button"
              onClick={addFaq}
              className="inline-flex items-center gap-1 rounded-xl border border-blue-200 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-cyan-300"
            >
              <Plus className="h-3.5 w-3.5" /> Add FAQ
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
