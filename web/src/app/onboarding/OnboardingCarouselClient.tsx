"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeft,
  ArrowRight,
  CalendarCheck,
  GraduationCap,
  Search,
  ShieldCheck,
  Sparkles,
  Video,
} from "lucide-react";

const SLIDES = [
  {
    step: "Step 1 of 4",
    title: "Welcome to MENTORA",
    subtitle: "Learn Better. Connect Smarter. Grow Together.",
    description:
      "Connect directly with admin-verified educators across Mathematics, Computing, Sciences, Languages, and Exam Prep on Web, Expo Go, and Native Android.",
    icon: GraduationCap,
    image: "/images/hero-learning.jpg",
    highlights: ["Verified Academic Profiles", "Transparent Session Pricing", "Light & Dark Academic UI"],
  },
  {
    step: "Step 2 of 4",
    title: "Explore & Book Without Conflicts",
    subtitle: "Smart filters & atomic calendar slot locks",
    description:
      "Filter educators by qualification, experience, hourly rate, language, mode, and real-time availability. Double booking is blocked automatically on the server.",
    icon: Search,
    image: "/images/academic-growth.jpg",
    highlights: ["UTC-Safe Local Timezone Display", "Razorpay (INR/UPI) & Stripe (USD)", "Tiered Cancellation Protection"],
  },
  {
    step: "Step 3 of 4",
    title: "Real-Time Chat & Live Classrooms",
    subtitle: "Seamless student-teacher interaction",
    description:
      "Join booking-secured video classes, download learning materials, submit assignments, and message teachers with real-time file and image attachments.",
    icon: Video,
    image: "/images/hero-learning.jpg",
    highlights: ["Protected Classroom Tokens", "Shared Materials & Assignments", "Instant Cross-Platform Alerts"],
  },
  {
    step: "Step 4 of 4",
    title: "Track Progress & MENTORA AI",
    subtitle: "Optional study support alongside human mentoring",
    description:
      "Build personalized study plans, ask guided revision questions with MENTORA AI, and track completed sessions and verified reviews.",
    icon: Sparkles,
    image: "/images/academic-growth.jpg",
    highlights: ["Separate Student & Teacher Onboarding", "Verified Credential Safeguards", "Synced Firebase Backend"],
  },
];

export function OnboardingCarouselClient() {
  const [index, setIndex] = useState(0);
  const current = SLIDES[index];
  const Icon = current.icon;

  return (
    <div className="rounded-3xl border border-blue-100 bg-white p-6 shadow-sm sm:p-10 dark:border-slate-800 dark:bg-slate-900">
      <div className="grid items-center gap-8 lg:grid-cols-2">
        <div className="overflow-hidden rounded-2xl border border-slate-100 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
          <Image
            src={current.image}
            alt={current.title}
            width={640}
            height={420}
            className="h-64 w-full object-cover sm:h-80"
            priority
          />
        </div>

        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-extrabold text-blue-700 dark:bg-blue-950 dark:text-cyan-300">
              <Icon className="h-3.5 w-3.5" /> {current.step}
            </span>
            <Link href="/login" className="text-xs font-bold text-slate-500 hover:text-blue-600">
              Skip to Login →
            </Link>
          </div>

          <div>
            <h1 className="text-2xl font-extrabold sm:text-3xl">{current.title}</h1>
            <p className="mt-1 text-sm font-semibold text-blue-600 dark:text-cyan-400">{current.subtitle}</p>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{current.description}</p>
          </div>

          <ul className="space-y-2">
            {current.highlights.map((h) => (
              <li key={h} className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> {h}
              </li>
            ))}
          </ul>

          <div className="flex items-center gap-2 pt-2">
            {SLIDES.map((s, idx) => (
              <button
                key={s.step}
                type="button"
                aria-label={`Go to ${s.step}`}
                onClick={() => setIndex(idx)}
                className={`h-2.5 rounded-full transition-all ${
                  idx === index ? "w-8 bg-blue-700" : "w-2.5 bg-slate-200 dark:bg-slate-700"
                }`}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              disabled={index === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold disabled:opacity-40 dark:border-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Previous
            </button>

            {index < SLIDES.length - 1 ? (
              <button
                type="button"
                onClick={() => setIndex((i) => Math.min(SLIDES.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-800"
              >
                Next Step <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/register/student"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 px-5 py-2.5 text-xs font-bold text-white"
                >
                  <CalendarCheck className="h-3.5 w-3.5" /> Join as Student
                </Link>
                <Link
                  href="/register/teacher"
                  className="rounded-xl border border-blue-200 px-4 py-2.5 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-cyan-300"
                >
                  Apply as Teacher
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
