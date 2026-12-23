"use client";

import React, { useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { HelpCircle, Send } from "lucide-react";
import { getFirebaseDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { StatusBadge } from "@/components/StatusBadge";
import type { Complaint } from "@/types/database";

export function SupportClient({
  userId,
  initialTickets,
}: {
  userId: string;
  initialTickets: Complaint[];
}) {
  const [tickets, setTickets] = useState<Complaint[]>(initialTickets);
  const [category, setCategory] = useState("technical");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const db = getFirebaseDb();
    if (!db) {
      setErr("Firebase Firestore is not configured.");
      return;
    }

    setLoading(true);
    setErr(null);
    try {
      const id = `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const now = new Date().toISOString();
      const payload: Complaint = {
        id,
        reporter_id: userId,
        reported_user_id: null,
        booking_id: null,
        category,
        subject: subject.trim(),
        description: description.trim(),
        status: "open",
        resolution_notes: null,
        created_at: now,
      };
      await setDoc(doc(db, COLLECTIONS.COMPLAINTS, id), payload);
      setTickets((prev) => [payload, ...prev]);
      setSubject("");
      setDescription("");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Failed to submit support ticket");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={submitTicket} className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-5 w-5 text-blue-600" />
          <h2 className="text-lg font-bold">Submit Support Ticket or Complaint</h2>
        </div>
        {err && <div className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{err}</div>}
        <div>
          <label className="mb-1 block text-xs font-semibold">Category</label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950">
            <option value="technical">Technical Issue</option>
            <option value="payment">Payment / Refund</option>
            <option value="no_show">Session No-Show</option>
            <option value="conduct">Conduct / Quality</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold">Subject</label>
          <input required value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold">Details</label>
          <textarea required rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" />
        </div>
        <button type="submit" disabled={loading} className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-bold text-white">
          <Send className="h-4 w-4" />
          {loading ? "Submitting..." : "Submit Ticket"}
        </button>
      </form>

      <div className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-bold">Your Tickets ({tickets.length})</h2>
        {tickets.length === 0 ? (
          <p className="text-sm text-slate-500">No tickets submitted yet.</p>
        ) : (
          <div className="space-y-3">
            {tickets.map((t) => (
              <div key={t.id} className="rounded-xl border border-slate-100 p-4 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{t.subject}</span>
                  <StatusBadge status={t.status} />
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{t.description}</p>
                {t.resolution_notes && (
                  <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                    Admin Resolution: {t.resolution_notes}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
