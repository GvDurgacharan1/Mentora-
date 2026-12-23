"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, HelpCircle, Mail, Search } from "lucide-react";

const TOPICS = [
  {
    category: "Booking & Calendar",
    q: "How does MENTORA prevent double booking across web and Android?",
    a: "Every booking and reschedule acquires an atomic server transaction lock per educator per UTC day (booking_locks). If two students attempt overlapping times simultaneously, only the first succeeds while the second receives a clean slot conflict prompt.",
  },
  {
    category: "Booking & Calendar",
    q: "How do timezones work when scheduling sessions?",
    a: "All availability and bookings are stored in UTC on Cloud Firestore and converted into your selected local timezone across calendar pickers, reminders, and Android scheduling dialogs.",
  },
  {
    category: "Payments & Refunds",
    q: "What payment gateways are supported and what if a payment fails?",
    a: "MENTORA supports Razorpay (INR/UPI/Cards/NetBanking) and Stripe (International Cards). If a payment declines or disconnects, your reservation displays a clear Retry Payment action with method switching under Checkout and Payments.",
  },
  {
    category: "Payments & Refunds",
    q: "How are cancellation refunds calculated?",
    a: "Cancelling 24+ hours ahead issues a 100% refund request; 2–24 hours issues 50%; under 2 hours is non-refundable unless cancelled by the educator or admin (100% refund).",
  },
  {
    category: "Educator Verification",
    q: "Why is my newly registered teacher profile Pending Verification?",
    a: "All new teacher profiles start in pending verification until an administrator reviews your uploaded academic credentials. Rejected profiles display explicit review notes and allow one-click resubmission.",
  },
  {
    category: "Live Classes",
    q: "Who can join a MENTORA live video classroom?",
    a: "Only the enrolled student, assigned teacher, or an active administrator receives a signed classroom access token after booking confirmation. Cancelled bookings revoke room entry automatically.",
  },
  {
    category: "Account & Security",
    q: "What should I do if my account shows Suspended?",
    a: "Review the notice on Account Suspended or email support via Contact & Support with your account email so an administrator can review and restore access.",
  },
];

const CATEGORIES = ["All", "Booking & Calendar", "Payments & Refunds", "Educator Verification", "Live Classes", "Account & Security"];

export function HelpCentreClient() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return TOPICS.filter((item) => {
      const catOk = category === "All" || item.category === category;
      const textOk =
        !q ||
        item.q.toLowerCase().includes(q) ||
        item.a.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return catOk && textOk;
    });
  }, [search, category]);

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search help articles (bookings, Razorpay retries, verification, offline mode)..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                category === c
                  ? "bg-blue-700 text-white"
                  : "border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <HelpCircle className="mx-auto mb-3 h-8 w-8 text-blue-600" />
          <p className="font-bold">No matching help topics found</p>
          <p className="mt-1 text-xs text-slate-500">Try another keyword or reach out directly to our support team.</p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setCategory("All");
            }}
            className="mt-4 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white"
          >
            Reset Search
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item, idx) => {
            const expanded = openIndex === idx;
            return (
              <div
                key={item.q}
                className="rounded-2xl border border-blue-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <button
                  type="button"
                  onClick={() => setOpenIndex(expanded ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 p-5 text-left"
                >
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-cyan-400">
                      {item.category}
                    </span>
                    <div className="mt-0.5 text-sm font-bold">{item.q}</div>
                  </div>
                  {expanded ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
                </button>
                {expanded && (
                  <div className="border-t border-slate-100 px-5 py-4 text-sm leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-blue-900 to-purple-800 p-6 text-white shadow-sm">
        <div>
          <h2 className="text-lg font-extrabold">Still need assistance?</h2>
          <p className="text-xs text-blue-100">Submit a support ticket or check platform policy pages anytime.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/contact"
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-blue-900 hover:bg-blue-50"
          >
            <Mail className="h-3.5 w-3.5" /> Contact Support
          </Link>
          <Link
            href="/cancellation-policy"
            className="rounded-xl border border-white/30 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10"
          >
            Cancellation Policy
          </Link>
        </div>
      </div>
    </div>
  );
}
