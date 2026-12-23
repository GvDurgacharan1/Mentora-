import React from "react";
import Link from "next/link";
import { GraduationCap } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-950">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-900 via-blue-600 to-purple-600 text-white">
                <GraduationCap className="h-5 w-5" />
              </div>
              <span className="text-lg font-extrabold text-slate-900 dark:text-white">MENTORA</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Learn Better. Connect Smarter. Grow Together. A smart student-teacher booking platform built for real academic progress.
            </p>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Platform</h4>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li><Link href="/teachers" className="hover:text-blue-600">Explore Teachers</Link></li>
              <li><Link href="/subjects" className="hover:text-blue-600">Academic Subjects</Link></li>
              <li><Link href="/how-it-works" className="hover:text-blue-600">How It Works</Link></li>
              <li><Link href="/about" className="hover:text-blue-600">About MENTORA</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Onboarding &amp; Help</h4>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li><Link href="/onboarding" className="hover:text-blue-600">Onboarding Tour</Link></li>
              <li><Link href="/register/student" className="hover:text-blue-600">Student Registration</Link></li>
              <li><Link href="/register/teacher" className="hover:text-blue-600">Become a Teacher</Link></li>
              <li><Link href="/help-centre" className="hover:text-blue-600">Help Centre</Link></li>
              <li><Link href="/contact" className="hover:text-blue-600">Contact &amp; Support</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Legal &amp; Policies</h4>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li><Link href="/privacy-policy" className="hover:text-blue-600">Privacy Policy</Link></li>
              <li><Link href="/terms" className="hover:text-blue-600">Terms &amp; Conditions</Link></li>
              <li><Link href="/cancellation-policy" className="hover:text-blue-600">Cancellation Policy</Link></li>
              <li><Link href="/login" className="hover:text-blue-600">Portal Sign In</Link></li>
            </ul>
          </div>
        </div>
        <div className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-slate-100 pt-6 text-xs text-slate-500 sm:flex-row dark:border-slate-800 dark:text-slate-400">
          <span>© 2026 MENTORA Education Platform. All rights reserved.</span>
        </div>
      </div>
    </footer>
  );
}
