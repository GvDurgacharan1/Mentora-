import React from "react";
import Link from "next/link";
import { Award, BookOpen, ShieldAlert } from "lucide-react";
import { Navbar } from "@/components/Navbar";

export default function RegisterSelectorPage() {
  return (
    <div className="min-h-screen bg-[#F0F7FF] dark:bg-[#070B14]">
      <Navbar />
      <main className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
        <div className="text-center">
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">Join MENTORA</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Student and Educator registration paths are separated for academic verification and security.
          </p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <Link
            href="/register/student"
            className="group rounded-3xl border border-blue-100 bg-white p-8 shadow-sm transition hover:-translate-y-1 hover:border-blue-500 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-cyan-400">
              <BookOpen className="h-6 w-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 group-hover:text-blue-700 dark:text-white">
              I am a Student
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Explore verified educators, book live 1-on-1 sessions, track learning hours, submit assignments, and message teachers.
            </p>
            <span className="mt-6 inline-block text-sm font-bold text-blue-700 dark:text-cyan-400">
              Register as Student →
            </span>
          </Link>

          <Link
            href="/register/teacher"
            className="group rounded-3xl border border-blue-100 bg-white p-8 shadow-sm transition hover:-translate-y-1 hover:border-purple-500 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300">
              <Award className="h-6 w-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-900 group-hover:text-purple-700 dark:text-white">
              I am a Teacher / Educator
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Create your academic profile, submit diplomas for admin verification, set subjects & rates, and teach online classes.
            </p>
            <span className="mt-6 inline-block text-sm font-bold text-purple-700 dark:text-purple-300">
              Apply as Teacher →
            </span>
          </Link>
        </div>

        <div className="mt-8 flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white/70 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
          <ShieldAlert className="h-4 w-4 text-amber-600" />
          <span>Administrator accounts are provisioned internally and cannot be publicly self-registered.</span>
        </div>
      </main>
    </div>
  );
}
