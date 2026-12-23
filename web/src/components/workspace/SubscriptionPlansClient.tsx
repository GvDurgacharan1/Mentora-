"use client";

import React, { useState } from "react";
import { Check, Crown, Sparkles } from "lucide-react";
import type { SubscriptionPlan, UserSubscription } from "@/types/database";

export function SubscriptionPlansClient({
  plans,
  initialActiveSubscription,
}: {
  plans: SubscriptionPlan[];
  initialActiveSubscription: UserSubscription | null;
}) {
  const [activeSub, setActiveSub] = useState<UserSubscription | null>(initialActiveSubscription);
  const [loadingSlug, setLoadingSlug] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const activeSlug = activeSub?.subscription_plans?.slug ?? "free";

  const choosePlan = async (plan: SubscriptionPlan) => {
    setLoadingSlug(plan.slug);
    setMsg(null);
    const res = await fetch("/api/subscriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        planSlug: plan.slug,
        provider: plan.slug === "free" ? "free" : "razorpay",
        currency: "INR",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg(data.error || "Could not update subscription plan.");
    } else if (data.subscription) {
      setActiveSub({ ...data.subscription, subscription_plans: data.plan });
      setMsg(`Switched to MENTORA ${plan.name} plan!`);
    }
    setLoadingSlug(null);
  };

  if (plans.length === 0) return null;

  return (
    <div className="space-y-4 rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold">
            <Crown className="h-5 w-5 text-amber-500" /> Optional MENTORA Membership Plans
          </h2>
          <p className="text-xs text-slate-500">
            Save on session fees and unlock priority educator matching across bookings.
          </p>
        </div>
        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold uppercase text-blue-700 dark:bg-blue-950 dark:text-cyan-300">
          Current Plan: {activeSlug}
        </span>
      </div>

      {msg && (
        <div className="rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
          {msg}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = activeSlug === plan.slug;
          const highlighted = plan.slug === "premium";
          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border p-5 transition ${
                highlighted
                  ? "border-purple-400 bg-gradient-to-b from-purple-50/50 to-white dark:border-purple-700 dark:from-purple-950/20 dark:to-slate-950"
                  : isCurrent
                  ? "border-blue-600 bg-blue-50/30 dark:border-blue-700 dark:bg-blue-950/20"
                  : "border-slate-200 dark:border-slate-800"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-base font-extrabold">{plan.name}</span>
                  {highlighted && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-purple-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      <Sparkles className="h-3 w-3" /> Popular
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-2xl font-extrabold text-blue-700 dark:text-cyan-400">
                    ₹{Number(plan.monthly_price_inr).toFixed(0)}
                  </span>
                  <span className="text-xs text-slate-500"> INR / month</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{plan.description}</p>
                <ul className="space-y-1.5 pt-1 text-xs text-slate-700 dark:text-slate-300">
                  {(plan.benefits || []).map((b, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent || loadingSlug === plan.slug}
                onClick={() => choosePlan(plan)}
                className={`mt-5 w-full rounded-xl py-2.5 text-xs font-bold transition ${
                  isCurrent
                    ? "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                    : "bg-gradient-to-r from-blue-700 to-purple-600 text-white hover:opacity-95"
                }`}
              >
                {isCurrent ? "Active Plan" : loadingSlug === plan.slug ? "Updating..." : `Choose ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
