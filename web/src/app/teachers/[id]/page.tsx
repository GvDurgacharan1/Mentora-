import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Award,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  Clock,
  Globe2,
  GraduationCap,
  Monitor,
  ShieldCheck,
  Star,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { TeacherBookingWidget } from "@/components/TeacherBookingWidget";
import { getSessionProfile } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  getDocById,
  hydrateReviews,
  hydrateTeachers,
  listCollection,
} from "@/lib/firebase/serverStore";
import type { BusySlot } from "@/lib/booking/slots";
import type {
  AvailabilitySlot,
  Booking,
  Qualification,
  Review,
  Subject,
  TeacherProfile,
  TeacherSubject,
} from "@/types/database";

export const dynamic = "force-dynamic";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MODE_LABELS: Record<string, string> = {
  online: "Online Classroom",
  in_person: "In-person Tutoring",
  hybrid: "Hybrid (Online & In-person)",
};

export default async function TeacherDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { userId, profile } = await getSessionProfile();
  const db = getAdminDb();

  if (!db) {
    notFound();
  }

  const rawTeacher = await getDocById<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, id);
  if (!rawTeacher) {
    notFound();
  }

  const [
    hydratedTeachers,
    allSubjects,
    rawQuals,
    availability,
    teacherBookings,
    rawReviews,
    favDoc,
  ] = await Promise.all([
    hydrateTeachers(db, [rawTeacher], { includeAllAvailability: true }),
    listCollection<Subject>(db, COLLECTIONS.SUBJECTS, {
      filters: [{ field: "is_active", op: "==", value: true }],
      sortField: "display_order",
      sortDir: "asc",
    }),
    listCollection<Qualification>(db, COLLECTIONS.TEACHER_QUALIFICATIONS, {
      filters: [
        { field: "teacher_id", op: "==", value: id },
        { field: "verification_status", op: "==", value: "approved" },
      ],
    }),
    listCollection<AvailabilitySlot>(db, COLLECTIONS.AVAILABILITY, {
      filters: [{ field: "teacher_id", op: "==", value: id }],
    }),
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [{ field: "teacher_id", op: "==", value: id }],
    }),
    listCollection<Review>(db, COLLECTIONS.REVIEWS, {
      filters: [
        { field: "teacher_id", op: "==", value: id },
        { field: "is_hidden", op: "==", value: false },
      ],
      sortField: "created_at",
      sortDir: "desc",
    }),
    userId
      ? getDocById<{ id: string }>(db, COLLECTIONS.FAVORITES, `${userId}_${id}`)
      : Promise.resolve(null),
  ]);

  const teacher = hydratedTeachers[0];
  const teacherSubjects = (teacher.teacher_subjects as (TeacherSubject & { subjects?: Subject })[]) ?? [];
  const qualifications = rawQuals;
  const existingBookings: BusySlot[] = teacherBookings
    .filter((b) => ["pending", "confirmed", "rescheduled"].includes(b.status))
    .map((b) => ({
      start_at: b.start_at,
      end_at: b.end_at,
      status: b.status as BusySlot["status"],
      id: b.id,
      subject_id: b.subject_id,
      group_session_id: b.group_session_id,
      group_capacity: b.group_capacity,
    }));
  const reviews = await hydrateReviews(db, rawReviews);
  const favData = favDoc;
  const openWindows = availability.filter((a) => !a.is_blocked);

  return (
    <div className="min-h-screen bg-[#F0F7FF] dark:bg-[#070B14]">
      <Navbar userRole={profile?.role} userName={profile?.full_name} />
      <main className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-3 lg:px-8">
        <div className="space-y-6 lg:col-span-2">
          {/* Header Card */}
          <div className="rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex flex-1 items-start gap-4">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-blue-800 to-purple-600 text-2xl font-bold text-white shadow-sm">
                  {teacher.profiles?.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={teacher.profiles.avatar_url}
                      alt={teacher.profiles.full_name || "Educator"}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    (teacher.profiles?.full_name || "T").charAt(0).toUpperCase()
                  )}
                </div>
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
                      {teacher.profiles?.full_name || "Verified Educator"}
                    </h1>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold capitalize text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {teacher.verification_status}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-blue-700 dark:text-cyan-400">
                    {teacher.primary_qualification
                      ? `${teacher.primary_qualification} — ${teacher.headline}`
                      : teacher.headline}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-400">
                    <span className="flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                      <Star className="h-4 w-4 fill-current" />
                      {Number(teacher.rating_avg).toFixed(1)} ({teacher.review_count} reviews)
                    </span>
                    <span className="flex items-center gap-1">
                      <Award className="h-4 w-4 text-blue-600" />
                      {teacher.years_experience} years experience • {teacher.total_sessions} sessions
                    </span>
                    <span className="flex items-center gap-1">
                      <Globe2 className="h-4 w-4 text-purple-600" />
                      {(teacher.languages || ["English"]).join(", ")}
                    </span>
                    <span className="flex items-center gap-1">
                      <Monitor className="h-4 w-4 text-cyan-600" />
                      {MODE_LABELS[teacher.teaching_mode || "online"] ?? "Online Classroom"}
                    </span>
                  </div>
                </div>
              </div>

              <a
                href="#book-session"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95 lg:hidden"
              >
                <CalendarDays className="h-4 w-4" /> Book Now (₹{Number(teacher.hourly_rate).toFixed(0)}/hr)
              </a>
            </div>

            <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                Professional Biography
              </h2>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {teacher.bio ||
                  "Experienced MENTORA educator offering structured 1-on-1 tutoring and milestone guidance."}
              </p>
            </div>
          </div>

          {/* Teaching Methodology */}
          <div className="rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
              <BookOpenCheck className="h-5 w-5 text-purple-600" /> Teaching Methodology
            </h2>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {teacher.teaching_methodology?.trim() ||
                "Lessons follow a diagnostic assessment -> concept mastery -> guided problem-solving structure with custom downloadable notes, milestone tracking, and exam-style feedback after every session."}
            </p>
          </div>

          {/* Subjects & Weekly Availability */}
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-4 text-base font-bold">Subjects & Session Rates</h2>
              {teacherSubjects.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Base rate ₹{Number(teacher.hourly_rate).toFixed(0)}/hr applies across listed topics.
                </p>
              ) : (
                <div className="space-y-3">
                  {teacherSubjects.map((ts) => (
                    <div
                      key={ts.id}
                      className="flex items-center justify-between rounded-xl bg-[#F0F7FF] p-3 dark:bg-slate-950"
                    >
                      <div>
                        <div className="text-sm font-semibold">{ts.subjects?.name}</div>
                        <div className="text-xs capitalize text-slate-500">
                          {(ts.proficiency_level || "all_levels").replace("_", " ")}
                        </div>
                      </div>
                      <span className="text-sm font-bold text-blue-700 dark:text-cyan-400">
                        ₹{Number(ts.hourly_rate).toFixed(0)}/hr
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
                <Clock className="h-4 w-4 text-blue-600" /> Open Teaching Windows (UTC)
              </h2>
              {openWindows.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {teacher.availability_summary || "Select a date in the booking calendar to view open slots."}
                </p>
              ) : (
                <div className="space-y-2">
                  {openWindows.map((slot) => (
                    <div
                      key={slot.id}
                      className="flex justify-between rounded-xl bg-[#F0F7FF] px-3 py-2 text-xs dark:bg-slate-950"
                    >
                      <span className="font-semibold">
                        {slot.is_recurring && slot.day_of_week !== null
                          ? WEEKDAYS[slot.day_of_week]
                          : slot.specific_date}
                      </span>
                      <span className="text-slate-600 dark:text-slate-400">
                        {slot.start_time.slice(0, 5)} – {slot.end_time.slice(0, 5)} UTC ({slot.slot_duration_minutes}m)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Education & Verified Qualifications */}
          <div className="rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
              <GraduationCap className="h-5 w-5 text-emerald-600" /> Education & Verified Credentials
            </h2>
            {qualifications.length === 0 ? (
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3 text-xs text-slate-700 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-slate-300">
                {teacher.primary_qualification || "Academic degree & identity verified by the MENTORA review team."}
              </div>
            ) : (
              <div className="space-y-3">
                {qualifications.map((q) => (
                  <div
                    key={q.id}
                    className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50/40 p-3 dark:border-emerald-900/40 dark:bg-emerald-950/20"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" />
                    <div>
                      <div className="text-sm font-semibold">{q.title}</div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        {q.institution} {q.year_obtained ? `• ${q.year_obtained}` : ""}{" "}
                        {q.field_of_study ? `• ${q.field_of_study}` : ""}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Student Reviews */}
          <div className="rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold">Student Reviews ({reviews.length})</h2>
              <Link href="#book-session" className="text-xs font-bold text-blue-700 hover:underline dark:text-cyan-400">
                Book a Session →
              </Link>
            </div>
            {reviews.length === 0 ? (
              <p className="text-xs text-slate-500">
                No reviews yet. Be the first student to rate a completed class with this educator!
              </p>
            ) : (
              <div className="space-y-4">
                {reviews.map((r) => (
                  <div
                    key={r.id}
                    className="border-b border-slate-100 pb-4 last:border-none dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{r.student?.full_name || "Student"}</span>
                      <span className="flex items-center gap-1 text-xs font-bold text-amber-600">
                        <Star className="h-3.5 w-3.5 fill-current" /> {r.rating}/5
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{r.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Guided Booking Wizard */}
        <div id="book-session" className="lg:sticky lg:top-24 lg:self-start">
          <TeacherBookingWidget
            teacherId={teacher.id}
            teacherName={teacher.profiles?.full_name || "Teacher"}
            teacherAvatarUrl={teacher.profiles?.avatar_url ?? null}
            teachingMode={teacher.teaching_mode || "online"}
            defaultRate={Number(teacher.hourly_rate)}
            commissionRate={Number(teacher.commission_rate)}
            teacherSubjects={teacherSubjects}
            allSubjects={allSubjects}
            availability={availability}
            existingBookings={existingBookings}
            viewerId={userId}
            viewerRole={profile?.role ?? null}
            viewerTimezone={profile?.timezone ?? null}
            initialFavorited={Boolean(favData)}
          />
        </div>
      </main>
      <Footer />
    </div>
  );
}
