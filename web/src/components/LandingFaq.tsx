"use client";

import React, { useState } from "react";
import { ChevronDown } from "lucide-react";

const FAQS = [
  {
    q: "How does MENTORA verify educators before they appear in search?",
    a: "Every teacher registers through a dedicated onboarding workflow and uploads academic degrees or teaching credentials. MENTORA administrators inspect each document before approving the teacher profile for public discovery.",
  },
  {
    q: "How are double-bookings prevented when two students pick the same slot?",
    a: "MENTORA enforces concurrency safety directly inside Cloud Firestore using ACID server transactions and exclusive per-teacher booking lock documents on overlapping intervals.",
  },
  {
    q: "Are my bookings, messages, and classes synced between Web and Android / Expo Go?",
    a: "Yes. All three applications—the Next.js Web platform, Expo Go mobile app, and native Kotlin Jetpack Compose Android app—connect to the exact same Firebase project (mentora-883e8), Cloud Firestore collections, Storage buckets, and real-time listeners.",
  },
  {
    q: "What happens if a session is cancelled or declined by a teacher?",
    a: "Our atomic cancellation and rejection procedures update the booking state, cancel the scheduled classroom link, notify both parties, and automatically open a refund record for any captured payment.",
  },
  {
    q: "Can administrators self-register from the public signup page?",
    a: "No. Public signup only exposes separate Student and Teacher paths. Server validation and Firestore Security Rules reject any client-supplied admin role claim and enforce permissions strictly.",
  },
];

export function LandingFaq() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <div className="space-y-3">
      {FAQS.map((item, idx) => {
        const isOpen = openIdx === idx;
        return (
          <div
            key={item.q}
            className="overflow-hidden rounded-2xl border border-blue-100 bg-white transition dark:border-slate-800 dark:bg-slate-900"
          >
            <button
              type="button"
              onClick={() => setOpenIdx(isOpen ? null : idx)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left"
            >
              <span className="text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                {item.q}
              </span>
              <ChevronDown
                className={`h-5 w-5 shrink-0 text-blue-600 transition-transform duration-200 dark:text-cyan-400 ${
                  isOpen ? "rotate-180" : ""
                }`}
              />
            </button>
            {isOpen && (
              <div className="border-t border-slate-100 px-6 py-4 text-sm leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                {item.a}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
