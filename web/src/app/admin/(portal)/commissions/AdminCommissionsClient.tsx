"use client";

import React, { useState } from "react";
import { Sparkles } from "lucide-react";
import type { SubscriptionPlan, TeacherProfile } from "@/types/database";

export function AdminCommissionsClient({
  initialTeachers,
  initialPlans,
}: {
  adminId?: string;
  initialTeachers: TeacherProfile[];
  initialPlans: SubscriptionPlan[];
}) {
  const [teachers, setTeachers] = useState(initialTeachers);
  const [rates, setRates] = useState<Record<string, string>>(
    Object.fromEntries(initialTeachers.map((t) => [t.id, String(t.commission_rate)]))
  );
  const [plans, setPlans] = useState(initialPlans);
  const [planDrafts, setPlanDrafts] = useState<
    Record<
      string,
      {
        monthlyPriceUsd: string;
        monthlyPriceInr: string;
        discountPercent: string;
        priorityBooking: boolean;
        description: string;
        benefitsText: string;
      }
    >
  >(
    Object.fromEntries(
      initialPlans.map((pl) => [
        pl.slug,
        {
          monthlyPriceUsd: String(pl.monthly_price_usd),
          monthlyPriceInr: String(pl.monthly_price_inr),
          discountPercent: String(pl.discount_percent),
          priorityBooking: pl.priority_booking,
          description: pl.description,
          benefitsText: (pl.benefits ?? []).join("\n"),
        },
      ])
    )
  );
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [savingSlug, setSavingSlug] = useState<string | null>(null);

  const updateRate = async (teacherId: string) => {
    const rateVal = Number(rates[teacherId]) || 15;
    setMsg(null);
    const res = await fetch("/api/admin/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "commission_update",
        teacherId,
        commissionRate: rateVal,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || "Could not update rate" });
    } else {
      setTeachers((prev) =>
        prev.map((t) => (t.id === teacherId ? { ...t, commission_rate: rateVal } : t))
      );
      setMsg({ type: "ok", text: `Teacher commission updated to ${rateVal}%.` });
    }
  };

  const applyDefaultToAll = async (defaultRate: number) => {
    setMsg(null);
    const res = await fetch("/api/admin/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "commission_bulk",
        commissionRate: defaultRate,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || "Bulk commission update failed" });
    } else {
      setTeachers((prev) => prev.map((t) => ({ ...t, commission_rate: defaultRate })));
      setRates(Object.fromEntries(teachers.map((t) => [t.id, String(defaultRate)])));
      setMsg({ type: "ok", text: `Applied ${defaultRate}% global commission across educators.` });
    }
  };

  const savePlan = async (slug: "free" | "plus" | "premium") => {
    const draft = planDrafts[slug];
    if (!draft) return;
    setSavingSlug(slug);
    setMsg(null);
    const res = await fetch("/api/subscriptions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug,
        monthlyPriceUsd: Number(draft.monthlyPriceUsd) || 0,
        monthlyPriceInr: Number(draft.monthlyPriceInr) || 0,
        discountPercent: Number(draft.discountPercent) || 0,
        priorityBooking: draft.priorityBooking,
        description: draft.description,
        benefits: draft.benefitsText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || "Could not update subscription plan" });
    } else {
      setPlans((prev) => prev.map((pl) => (pl.slug === slug ? data.plan : pl)));
      setMsg({ type: "ok", text: `Updated ${slug.toUpperCase()} subscription pricing & benefits.` });
    }
    setSavingSlug(null);
  };

  return (
    <div className="space-y-8">
      {msg && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium ${
            msg.type === "ok"
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              : "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Teacher Commissions Section */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Educator Commission Rates</h2>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Quick Global Presets:</span>
            {[10, 15, 20].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => applyDefaultToAll(pct)}
                className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-cyan-300"
              >
                Set All {pct}%
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-blue-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 text-xs uppercase text-slate-500 dark:border-slate-800">
              <tr>
                <th className="px-5 py-3.5">Teacher</th>
                <th className="px-5 py-3.5">Hourly Rate</th>
                <th className="px-5 py-3.5">Commission (%)</th>
                <th className="px-5 py-3.5 text-right">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {teachers.map((t) => (
                <tr key={t.id}>
                  <td className="px-5 py-3.5 font-semibold">
                    {t.profiles?.full_name || t.profiles?.email}
                  </td>
                  <td className="px-5 py-3.5">₹{Number(t.hourly_rate).toFixed(2)}</td>
                  <td className="px-5 py-3.5">
                    <input
                      type="number"
                      min={0}
                      max={80}
                      value={rates[t.id] ?? "15"}
                      onChange={(e) => setRates((prev) => ({ ...prev, [t.id]: e.target.value }))}
                      className="w-24 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => updateRate(t.id)}
                      className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
                    >
                      Update
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Subscription Plan Pricing & Benefits Manager */}
      <div className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Sparkles className="h-5 w-5 text-purple-600" /> Configure Student Subscription Plans
        </h2>

        <div className="grid gap-4 lg:grid-cols-3">
          {plans.map((pl) => {
            const draft = planDrafts[pl.slug];
            if (!draft) return null;
            return (
              <div
                key={pl.id}
                className="space-y-3 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between">
                  <div className="text-base font-extrabold">{pl.name}</div>
                  <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold uppercase text-blue-700 dark:bg-slate-800 dark:text-cyan-300">
                    {pl.slug}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500">USD / mo</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={draft.monthlyPriceUsd}
                      onChange={(e) =>
                        setPlanDrafts((p) => ({
                          ...p,
                          [pl.slug]: { ...draft, monthlyPriceUsd: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500">INR / mo</label>
                    <input
                      type="number"
                      min={0}
                      value={draft.monthlyPriceInr}
                      onChange={(e) =>
                        setPlanDrafts((p) => ({
                          ...p,
                          [pl.slug]: { ...draft, monthlyPriceInr: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500">Discount %</label>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={draft.discountPercent}
                      onChange={(e) =>
                        setPlanDrafts((p) => ({
                          ...p,
                          [pl.slug]: { ...draft, discountPercent: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-500">Description</label>
                  <input
                    type="text"
                    value={draft.description}
                    onChange={(e) =>
                      setPlanDrafts((p) => ({
                        ...p,
                        [pl.slug]: { ...draft, description: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-500">
                    Benefits (one per line)
                  </label>
                  <textarea
                    rows={4}
                    value={draft.benefitsText}
                    onChange={(e) =>
                      setPlanDrafts((p) => ({
                        ...p,
                        [pl.slug]: { ...draft, benefitsText: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={draft.priorityBooking}
                    onChange={(e) =>
                      setPlanDrafts((p) => ({
                        ...p,
                        [pl.slug]: { ...draft, priorityBooking: e.target.checked },
                      }))
                    }
                  />
                  Enable Priority Booking &amp; Support
                </label>

                <button
                  type="button"
                  disabled={savingSlug === pl.slug}
                  onClick={() => savePlan(pl.slug)}
                  className="w-full rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 py-2 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
                >
                  {savingSlug === pl.slug ? "Saving..." : `Save ${pl.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
