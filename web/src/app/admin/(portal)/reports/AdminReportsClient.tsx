"use client";

import React from "react";
import { Download } from "lucide-react";
import { DistributionDonutChart, MetricBarChart } from "@/components/Charts";
import { StatusBadge } from "@/components/StatusBadge";

interface ChartPoint {
  label: string;
  value: number;
  secondaryValue: number;
}

interface PopularSubjectRow {
  name: string;
  category: string;
  bookingsCount: number;
  grossUsd: number;
}

interface TeacherPerformanceRow {
  id: string;
  name: string;
  verificationStatus: string;
  ratingAvg: number;
  reviewCount: number;
  completedSessions: number;
  netRevenue: number;
}

export function AdminReportsClient({
  studentCount,
  teacherCount,
  grossVolume,
  netCommission,
  totalPayouts,
  subscriptionRevenue,
  activeSubscriptionCount,
  providerCounts,
  paymentStatusCounts,
  planDistribution,
  bookingTrendData,
  userGrowthData,
  revenueTrendData,
  byBookingStatus,
  popularSubjects,
  teacherPerformance,
  studentEngagement,
}: {
  studentCount: number;
  teacherCount: number;
  grossVolume: number;
  netCommission: number;
  totalPayouts: number;
  subscriptionRevenue: number;
  activeSubscriptionCount: number;
  providerCounts: { razorpay: number; stripe: number; sandbox: number };
  paymentStatusCounts: { paid: number; failed: number; refunded: number; pending: number };
  planDistribution: Array<{ label: string; value: number; color: string }>;
  bookingTrendData: ChartPoint[];
  userGrowthData: ChartPoint[];
  revenueTrendData: ChartPoint[];
  byBookingStatus: Record<string, number>;
  popularSubjects: PopularSubjectRow[];
  teacherPerformance: TeacherPerformanceRow[];
  studentEngagement: {
    activeStudents: number;
    totalCompletedSessions: number;
    totalLearningMinutes: number;
    avgStreakDays: number;
  };
}) {
  return (
    <div className="space-y-6">
      {/* Header & Authorized PDF / Excel Export Center */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Executive Analytics &amp; Reports</h1>
          <p className="text-sm text-slate-500">
            User growth, booking trends, popular subjects, educator performance, learner engagement, and revenue exports.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { type: "revenue", label: "Revenue" },
            { type: "bookings", label: "Bookings" },
            { type: "teachers", label: "Teachers" },
            { type: "students", label: "Students" },
            { type: "audit", label: "Audit" },
          ].map((exp) => (
            <div key={exp.type} className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
              <span className="px-2 text-xs font-bold text-slate-700 dark:text-slate-200">{exp.label}</span>
              <a
                href={`/api/admin/reports/export?type=${exp.type}&format=pdf`}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300"
              >
                <Download className="h-3 w-3" /> PDF
              </a>
              <a
                href={`/api/admin/reports/export?type=${exp.type}&format=xlsx`}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-blue-800"
              >
                <Download className="h-3 w-3" /> Excel
              </a>
            </div>
          ))}
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Students / Teachers</div>
          <div className="mt-1 text-2xl font-extrabold">
            {studentCount} / {teacherCount}
          </div>
        </div>
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Gross Paid Volume</div>
          <div className="mt-1 text-2xl font-extrabold">₹{grossVolume.toFixed(2)}</div>
        </div>
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Platform Commission</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600">
            ₹{netCommission.toFixed(2)}
          </div>
        </div>
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Teacher Payouts</div>
          <div className="mt-1 text-2xl font-extrabold text-blue-700 dark:text-cyan-400">
            ₹{totalPayouts.toFixed(2)}
          </div>
        </div>
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Subscription Revenue</div>
          <div className="mt-1 text-2xl font-extrabold text-purple-600">
            ₹{subscriptionRevenue.toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-400">{activeSubscriptionCount} active member(s)</div>
        </div>
      </div>

      {/* User Growth + Revenue Trends */}
      <div className="grid gap-6 lg:grid-cols-2">
        <MetricBarChart
          title="User Growth Trend"
          subtitle="Monthly newly registered students vs educators"
          data={userGrowthData}
          primaryLabel="Students"
          secondaryLabel="Teachers"
        />
        <MetricBarChart
          title="Revenue & Commission Trends"
          subtitle="Monthly captured gross volume vs platform commission (₹)"
          data={revenueTrendData}
          primaryLabel="Gross (₹)"
          secondaryLabel="Commission (₹)"
          valuePrefix="₹"
        />
      </div>

      {/* Booking Trends + Lifecycle Donut */}
      <div className="grid gap-6 lg:grid-cols-2">
        <MetricBarChart
          title="Booking Trends"
          subtitle="Monthly bookings count vs billed value (₹)"
          data={bookingTrendData}
          primaryLabel="Bookings"
          secondaryLabel="Value (₹)"
        />
        <DistributionDonutChart
          title="Booking Lifecycle Distribution"
          subtitle="Platform bookings by current status"
          segments={[
            { label: "confirmed", value: byBookingStatus.confirmed ?? 0, color: "#2563EB" },
            { label: "completed", value: byBookingStatus.completed ?? 0, color: "#10B981" },
            {
              label: "pending",
              value: (byBookingStatus.pending ?? 0) + (byBookingStatus.rescheduled ?? 0),
              color: "#F59E0B",
            },
            {
              label: "cancelled",
              value: (byBookingStatus.cancelled ?? 0) + (byBookingStatus.rejected ?? 0),
              color: "#EF4444",
            },
          ]}
        />
      </div>

      {/* Student Engagement + Gateway + Subscriptions */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-sm font-bold">Student Engagement Metrics</div>
          <div className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Active Students</span>
              <strong>{studentEngagement.activeStudents}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Completed Sessions</span>
              <strong>{studentEngagement.totalCompletedSessions}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Total Learning Hours</span>
              <strong>{(studentEngagement.totalLearningMinutes / 60).toFixed(1)} hrs</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Average Learning Streak</span>
              <strong>{studentEngagement.avgStreakDays.toFixed(1)} days</strong>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-sm font-bold">Gateway Share &amp; Payment Outcomes</div>
          <div className="mt-3 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span>Razorpay (INR / UPI)</span>
              <strong>₹{providerCounts.razorpay.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between">
              <span>Stripe (Cards)</span>
              <strong>₹{providerCounts.stripe.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between">
              <span>Server Sandbox</span>
              <strong>₹{providerCounts.sandbox.toFixed(2)}</strong>
            </div>
            <div className="border-t border-slate-100 pt-2 dark:border-slate-800 flex justify-between">
              <span>Paid / Failed / Refunded / Pending</span>
              <strong>
                {paymentStatusCounts.paid} / {paymentStatusCounts.failed} /{" "}
                {paymentStatusCounts.refunded} / {paymentStatusCounts.pending}
              </strong>
            </div>
          </div>
        </div>

        <DistributionDonutChart
          title="Subscription Plan Distribution"
          subtitle="Active memberships across Free, Plus & Premium"
          segments={planDistribution}
        />
      </div>

      {/* Popular Subjects + Teacher Performance Leaderboards */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 text-base font-bold">Popular Academic Subjects</h2>
          {popularSubjects.length === 0 ? (
            <p className="text-xs text-slate-500">No subject booking activity recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {popularSubjects.slice(0, 8).map((sub) => (
                <div
                  key={sub.name}
                  className="flex items-center justify-between rounded-xl bg-[#F0F7FF] px-4 py-2.5 text-xs dark:bg-slate-950"
                >
                  <div>
                    <div className="font-bold">{sub.name}</div>
                    <div className="text-[11px] text-slate-500">{sub.category}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold">{sub.bookingsCount} booking(s)</div>
                    <div className="text-[11px] text-emerald-600">₹{sub.grossUsd.toFixed(2)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 text-base font-bold">Educator Performance</h2>
          {teacherPerformance.length === 0 ? (
            <p className="text-xs text-slate-500">No educator activity recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {teacherPerformance.slice(0, 8).map((tp) => (
                <div
                  key={tp.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F0F7FF] px-4 py-2.5 text-xs dark:bg-slate-950"
                >
                  <div>
                    <div className="flex items-center gap-2 font-bold">
                      <span>{tp.name}</span>
                      <StatusBadge status={tp.verificationStatus} />
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {tp.ratingAvg.toFixed(1)}★ ({tp.reviewCount} reviews) • {tp.completedSessions} completed
                    </div>
                  </div>
                  <div className="font-extrabold text-emerald-600">₹{tp.netRevenue.toFixed(2)} net</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
