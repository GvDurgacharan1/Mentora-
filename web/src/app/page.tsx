import React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  CreditCard,
  Globe2,
  Layers,
  Lock,
  MessageSquare,
  Quote,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  TrendingUp,
  Video,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { SetupBanner } from "@/components/SetupBanner";
import { HeroSearchBar } from "@/components/HeroSearchBar";
import { LandingFaq } from "@/components/LandingFaq";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateReviews, hydrateTeachers, listCollection } from "@/lib/firebase/serverStore";
import { getSessionProfile } from "@/lib/auth/guards";
import type { Review, Subject, TeacherProfile } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { profile, configured } = await getSessionProfile();
  const db = getAdminDb();

  let subjects: Subject[] = [];
  let featuredTeachers: TeacherProfile[] = [];
  let liveReviews: Review[] = [];

  if (db) {
    const [subjData, rawTeachers, rawReviews] = await Promise.all([
      listCollection<Subject>(db, COLLECTIONS.SUBJECTS, {
        filters: [{ field: "is_active", op: "==", value: true }],
        limit: 100,
      }),
      listCollection<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, {
        filters: [{ field: "verification_status", op: "==", value: "approved" }],
        sortField: "rating_avg",
        sortDir: "desc",
        limit: 4,
      }),
      listCollection<Review>(db, COLLECTIONS.REVIEWS, {
        sortField: "created_at",
        sortDir: "desc",
        limit: 50,
        useServerOrder: true,
      }),
    ]);
    subjects = subjData
      .sort((a, b) => Number(a.display_order) - Number(b.display_order))
      .slice(0, 12);
    [featuredTeachers, liveReviews] = await Promise.all([
      hydrateTeachers(db, rawTeachers),
      hydrateReviews(
        db,
        rawReviews.filter((review) => !review.is_hidden && review.rating >= 4).slice(0, 3)
      ),
    ]);
  }

  const categoryCounts = new Map<string, number>();
  subjects.forEach((s) => categoryCounts.set(s.category, (categoryCounts.get(s.category) ?? 0) + 1));
  const popularCategories = Array.from(categoryCounts.entries());

  return (
    <div className="min-h-screen bg-[#F0F7FF] text-slate-900 dark:bg-[#070B14] dark:text-slate-100">
      {!configured && <SetupBanner />}
      <Navbar userRole={profile?.role} userName={profile?.full_name} />

      {/* 1. Hero Section with Teacher Search Bar, Dual CTAs & Educational Illustration */}
      <section className="relative overflow-hidden border-b border-blue-100 bg-gradient-to-br from-[#0F172A] via-[#1E3A8A] to-[#312E81] py-16 text-white sm:py-20 dark:border-slate-800">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3.5 py-1.5 text-xs font-semibold text-cyan-200">
              <Sparkles className="h-3.5 w-3.5" />
              Learn Better. Connect Smarter. Grow Together.
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
              Personalized 1-on-1 Learning With{" "}
              <span className="bg-gradient-to-r from-cyan-300 to-purple-300 bg-clip-text text-transparent">
                Verified Educators
              </span>
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-blue-100/90 sm:text-lg">
              A Smart Student-Teacher Booking Platform for Seamless Learning, Real-Time Interaction,
              and Personalized Academic Support—synchronized across Web, Expo Go, and Android.
            </p>

            {/* Interactive Teacher Search Bar */}
            <HeroSearchBar subjects={subjects} />

            {/* Dual Action Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/teachers"
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg transition hover:bg-cyan-300"
              >
                Explore Teachers
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/subjects"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
              >
                <BookOpen className="h-4 w-4 text-cyan-300" />
                Explore Subjects
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-semibold text-cyan-200 underline-offset-4 hover:underline"
              >
                Get Started Free →
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-slate-950/40 p-2 shadow-2xl backdrop-blur-md">
              <Image
                src="/images/hero-learning.jpg"
                alt="MENTORA live 1-on-1 online tutoring classroom with interactive whiteboard and scheduling"
                width={960}
                height={720}
                priority
                className="h-auto w-full rounded-2xl object-cover"
              />
              <div className="mt-2 grid grid-cols-3 gap-2 px-1 pb-1 text-center text-[11px]">
                <div className="rounded-xl bg-white/10 px-2 py-2">
                  <div className="font-bold text-cyan-300">Verified</div>
                  <div className="text-blue-100/80">Credential checks</div>
                </div>
                <div className="rounded-xl bg-white/10 px-2 py-2">
                  <div className="font-bold text-emerald-300">Conflict-Free</div>
                  <div className="text-blue-100/80">GiST booking lock</div>
                </div>
                <div className="rounded-xl bg-white/10 px-2 py-2">
                  <div className="font-bold text-purple-300">Live Sync</div>
                  <div className="text-blue-100/80">Web & Android</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Featured Verified Teachers (Live from Cloud Firestore) */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-cyan-400">
              Academic Marketplace
            </span>
            <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
              Featured Verified Teachers
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Educators approved by MENTORA administrators after credential review.
            </p>
          </div>
          <Link href="/teachers" className="text-sm font-semibold text-blue-700 hover:underline dark:text-cyan-400">
            Browse all teachers →
          </Link>
        </div>

        {featuredTeachers.length === 0 ? (
          <div className="rounded-2xl border border-blue-100 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <Award className="mx-auto mb-3 h-8 w-8 text-blue-600 dark:text-cyan-400" />
            <h3 className="text-base font-semibold">No verified teachers published yet</h3>
            <p className="mx-auto mt-1 max-w-lg text-sm text-slate-500 dark:text-slate-400">
              Connect your Firebase project (<code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs dark:bg-slate-800">mentora-883e8</code>) and approve teachers (or run{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs dark:bg-slate-800">
                npm run seed:firebase
              </code>
              ) to populate verified educators here.
            </p>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {featuredTeachers.map((teacher) => (
              <Link
                key={teacher.id}
                href={`/teachers/${teacher.id}`}
                className="group rounded-2xl border border-blue-100 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:border-blue-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-700 to-purple-600 text-lg font-bold text-white">
                    {(teacher.profiles?.full_name || "T").charAt(0).toUpperCase()}
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verified
                  </span>
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-blue-700 dark:text-white dark:group-hover:text-cyan-400">
                  {teacher.profiles?.full_name || "Educator"}
                </h3>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                  {teacher.headline}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <span className="flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                    <Star className="h-3.5 w-3.5 fill-current" />
                    {Number(teacher.rating_avg).toFixed(1)} ({teacher.review_count})
                  </span>
                  <span className="font-bold text-blue-700 dark:text-cyan-400">
                    ₹{Number(teacher.hourly_rate).toFixed(0)}/hr
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* 3. Popular Subject Categories & Disciplines */}
      <section className="border-y border-blue-100 bg-white py-16 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400">
                Curriculum Directory
              </span>
              <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
                Popular Subject Categories
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Explore structured subjects across STEM, languages, design, and economics.
              </p>
            </div>
            <Link href="/subjects" className="text-sm font-semibold text-blue-700 hover:underline dark:text-cyan-400">
              All subjects →
            </Link>
          </div>

          {popularCategories.length > 0 && (
            <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {popularCategories.map(([category, count]) => (
                <Link
                  key={category}
                  href={`/subjects`}
                  className="flex items-center justify-between rounded-2xl border border-blue-100 bg-[#F0F7FF] px-4 py-3.5 transition hover:border-blue-400 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">{category}</div>
                    <div className="text-xs text-slate-500">{count} subject{count > 1 ? "s" : ""}</div>
                  </div>
                  <Layers className="h-4 w-4 text-blue-600 dark:text-cyan-400" />
                </Link>
              ))}
            </div>
          )}

          {subjects.length === 0 ? (
            <p className="text-sm text-slate-500">
              Connect Firebase and run <code className="rounded bg-slate-100 px-1 py-0.5 dark:bg-slate-800">npm run seed:firebase</code> to populate subjects.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {subjects.slice(0, 6).map((subject) => (
                <Link
                  key={subject.id}
                  href={`/teachers?subject=${subject.slug}`}
                  className="rounded-2xl border border-blue-100 bg-[#F0F7FF]/60 p-5 transition hover:border-blue-300 hover:bg-white dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700"
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded-lg bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-800 dark:bg-blue-950 dark:text-cyan-300">
                      {subject.category}
                    </span>
                    <BookOpen className="h-4 w-4 text-blue-600 dark:text-cyan-400" />
                  </div>
                  <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">{subject.name}</h3>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">{subject.description}</p>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4. How It Works + Academic Illustration */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-3xl border border-blue-100 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <Image
                src="/images/academic-growth.jpg"
                alt="Educator verifying credentials, tracking student analytics, and conducting online lessons"
                width={900}
                height={680}
                className="h-auto w-full rounded-2xl object-cover"
              />
            </div>
          </div>

          <div className="space-y-6 lg:col-span-7">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-cyan-400">
                How It Works
              </span>
              <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
                From Discovery to Live Classroom in Three Simple Steps
              </h2>
            </div>

            <div className="space-y-4">
              {[
                {
                  icon: CheckCircle2,
                  title: "1. Compare Verified Educators",
                  desc: "Filter educators by subject, hourly rate, verified diplomas, languages, and student ratings.",
                },
                {
                  icon: CreditCard,
                  title: "2. Reserve & Pay Without Slot Conflicts",
                  desc: "Pick open times backed by PostgreSQL advisory locks and GiST double-booking prevention.",
                },
                {
                  icon: Video,
                  title: "3. Join Live Sessions & Track Progress",
                  desc: "Attend integrated video rooms, download materials, submit assignments, and message in real time.",
                },
              ].map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.title}
                    className="flex items-start gap-4 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-cyan-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">{step.title}</h3>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{step.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 5. Platform Benefits */}
      <section className="border-y border-blue-100 bg-white py-16 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <span className="text-xs font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400">
              Platform Benefits
            </span>
            <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
              Built for Students, Teachers, and Academic Integrity
            </h2>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: ShieldCheck, title: "Admin-Verified Teachers", desc: "Every degree certificate and credential is reviewed before appearing in search." },
              { icon: CalendarCheck, title: "Atomic Double-Booking Guard", desc: "Concurrent requests for the same slot never overwrite or double-book a teacher." },
              { icon: MessageSquare, title: "Realtime Chat & Attachments", desc: "Share PDFs, screenshots, and study prompts across Web, Expo Go, and Android." },
              { icon: TrendingUp, title: "Structured Progress Analytics", desc: "Track learning hours, attendance status, graded submissions, and streak milestones." },
              { icon: Lock, title: "Row-Level Database Security", desc: "Role permissions and commission calculations are enforced in PostgreSQL." },
              { icon: Smartphone, title: "Unified Web & Native Mobile", desc: "Full parity across Next.js web, Expo Go, and native Kotlin Jetpack Compose." },
            ].map((b) => {
              const Icon = b.icon;
              return (
                <div
                  key={b.title}
                  className="rounded-2xl border border-blue-100 bg-[#F0F7FF]/50 p-6 transition hover:bg-white hover:shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-700 to-purple-600 text-white">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{b.title}</h3>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{b.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. Testimonials */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-cyan-400">
              Community Feedback
            </span>
            <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
              Trusted by Learners & Educators
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <Globe2 className="h-4 w-4 text-blue-600" />
            {liveReviews.length > 0 ? "Verified student session reviews" : "Platform feedback highlights"}
          </span>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {(liveReviews.length > 0
            ? liveReviews.map((r) => ({
                id: r.id,
                name: r.student?.full_name || "Verified Student",
                role: "Completed Session Review",
                rating: r.rating,
                quote: r.comment,
              }))
            : [
                {
                  id: "t-1",
                  name: "Computer Science Undergraduate",
                  role: "Algorithms & Systems Learner",
                  rating: 5,
                  quote:
                    "Booking office hours, uploading assignment drafts, and jumping straight into the classroom link from my phone saved hours every week.",
                },
                {
                  id: "t-2",
                  name: "Applied Mathematics Educator",
                  role: "Verified Mentor",
                  rating: 5,
                  quote:
                    "Credential verification gives students immediate confidence, and automatic commission breakdowns make managing payouts effortless.",
                },
                {
                  id: "t-3",
                  name: "Graduate Engineering Student",
                  role: "Physics & Calculus Track",
                  rating: 5,
                  quote:
                    "Real-time messaging and instant schedule sync between desktop web and Expo Go keep every tutoring session organized.",
                },
              ]
          ).map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <Quote className="h-5 w-5 text-purple-500" />
                  <span className="flex items-center gap-0.5 text-xs font-bold text-amber-500">
                    {Array.from({ length: item.rating }).map((_, idx) => (
                      <Star key={idx} className="h-3.5 w-3.5 fill-current" />
                    ))}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  &ldquo;{item.quote}&rdquo;
                </p>
              </div>
              <div className="mt-5 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="text-sm font-bold text-slate-900 dark:text-white">{item.name}</div>
                <div className="text-xs text-slate-500">{item.role}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 7. FAQ Section */}
      <section className="border-t border-blue-100 bg-white py-16 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 text-center">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-cyan-400">
              Frequently Asked Questions
            </span>
            <h2 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
              Everything You Need to Know
            </h2>
          </div>
          <LandingFaq />
        </div>
      </section>

      <Footer />
    </div>
  );
}
