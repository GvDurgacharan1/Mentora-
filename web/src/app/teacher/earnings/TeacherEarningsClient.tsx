"use client";

import React, { useMemo, useState } from "react";
import { Download, IndianRupee } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import { buildExcelXlsx, buildTablePdf } from "@/lib/export/documents";
import { summarizeTeacherEarnings } from "@/lib/payments/providers";
import type { Payment, PayoutRecord } from "@/types/database";

interface RefundSummaryRow {
  id: string;
  booking_id: string;
  payment_id: string;
  amount: number;
  status: string;
  reason?: string;
  created_at: string;
}

export function TeacherEarningsClient({
  payments,
  completedBookingIds,
  refunds,
  payouts,
}: {
  payments: Payment[];
  completedBookingIds: string[];
  refunds: RefundSummaryRow[];
  payouts: PayoutRecord[];
}) {
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const completedSet = useMemo(() => new Set(completedBookingIds), [completedBookingIds]);
  const processedRefunds = useMemo(
    () => refunds.filter((r) => r.status === "processed"),
    [refunds]
  );

  const summary = useMemo(
    () => summarizeTeacherEarnings(payments, completedSet, processedRefunds, payouts),
    [completedSet, payments, payouts, processedRefunds]
  );

  const filteredPayments = useMemo(
    () =>
      statusFilter === "all"
        ? payments
        : payments.filter((p) => p.status === statusFilter),
    [payments, statusFilter]
  );

  const buildReportRows = () => {
    const header = [
      "Receipt",
      "BookingRef",
      "Provider",
      "Method",
      "GrossINR",
      "CommissionINR",
      "NetPayoutINR",
      "Status",
      "Date",
    ];
    const rows = filteredPayments.map((p) => [
      p.receipt_number || p.id.slice(0, 8),
      p.bookings?.booking_ref || p.booking_id.slice(0, 8),
      p.provider,
      p.payment_method || "card",
      Number(Number(p.amount).toFixed(2)),
      Number(Number(p.platform_fee).toFixed(2)),
      Number(Number(p.teacher_payout).toFixed(2)),
      p.status,
      p.created_at,
    ]);
    return { header, rows };
  };

  const triggerDownload = (bytes: Uint8Array, mime: string, filename: string) => {
    const blob = new Blob([new Uint8Array(bytes)], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const { header, rows } = buildReportRows();
    const bytes = buildTablePdf({
      title: "MENTORA Teacher Earnings Statement (INR)",
      headers: header,
      rows,
    });
    triggerDownload(
      bytes,
      "application/pdf",
      `mentora-teacher-earnings-${new Date().toISOString().slice(0, 10)}.pdf`
    );
  };

  const exportExcel = () => {
    const { header, rows } = buildReportRows();
    const bytes = buildExcelXlsx({
      sheetName: "TeacherEarnings",
      headers: header,
      rows,
    });
    triggerDownload(
      bytes,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      `mentora-teacher-earnings-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  return (
    <div className="space-y-6">
      {/* 6 Financial Summary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">Total Net Earnings</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600">
            ₹{summary.totalNetEarnings.toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Gross ₹{summary.grossEarnings.toFixed(2)} across paid bookings
          </div>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">Available Balance</div>
          <div className="mt-1 text-2xl font-extrabold text-blue-700 dark:text-cyan-400">
            ₹{summary.availableBalance.toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Eligible for payout ({summary.completedPaidSessionsCount} completed paid sessions)
          </div>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">Pending Earnings</div>
          <div className="mt-1 text-2xl font-extrabold text-indigo-600 dark:text-indigo-400">
            ₹{summary.pendingEarnings.toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Paid sessions awaiting completion
          </div>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">Platform Commission</div>
          <div className="mt-1 text-2xl font-extrabold text-amber-600">
            -₹{summary.commissionTotal.toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Platform service &amp; payment infrastructure fee
          </div>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">Refund Adjustments</div>
          <div className="mt-1 text-2xl font-extrabold text-rose-600">
            -₹{summary.refundAdjustments.toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {processedRefunds.length} processed refund adjustment(s)
          </div>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500">Disbursed Payouts</div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
            ₹{summary.payoutTotal.toFixed(2)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {payouts.length} payout transfer record(s)
          </div>
        </div>
      </div>

      {/* Filters & Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {["all", "paid", "pending", "failed", "refunded", "partially_refunded"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold capitalize transition ${
                statusFilter === st
                  ? "bg-blue-700 text-white"
                  : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {st.replace("_", " ")}
            </button>
          ))}
        </div>

        {filteredPayments.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportPdf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <Download className="h-3.5 w-3.5" /> Export PDF
            </button>
            <button
              type="button"
              onClick={exportExcel}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-cyan-300"
            >
              <Download className="h-3.5 w-3.5" /> Export Excel
            </button>
          </div>
        )}
      </div>

      {/* Session Payments Ledger */}
      {filteredPayments.length === 0 ? (
        <EmptyState
          icon={IndianRupee}
          title="No matching session transactions"
          description="Session earnings from paid student bookings appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-blue-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 text-xs uppercase text-slate-500 dark:border-slate-800">
              <tr>
                <th className="px-5 py-3.5">Date &amp; Receipt</th>
                <th className="px-5 py-3.5">Booking</th>
                <th className="px-5 py-3.5">Gateway</th>
                <th className="px-5 py-3.5">Gross</th>
                <th className="px-5 py-3.5">Commission</th>
                <th className="px-5 py-3.5">Net</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredPayments.map((p) => {
                const isCompleted = completedSet.has(p.booking_id);
                return (
                  <tr key={p.id}>
                    <td className="px-5 py-3.5 text-xs">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {new Date(p.created_at).toLocaleDateString()}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {p.receipt_number || p.id.slice(0, 8).toUpperCase()}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <div className="font-mono font-bold text-slate-700 dark:text-slate-200">
                        {p.bookings?.booking_ref || p.booking_id.slice(0, 8)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {isCompleted ? "Completed Session" : p.bookings?.status || "Scheduled"}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs capitalize">
                      {p.provider} / {p.payment_method || "card"}
                    </td>
                    <td className="px-5 py-3.5">₹{Number(p.amount).toFixed(2)}</td>
                    <td className="px-5 py-3.5 text-amber-600">-₹{Number(p.platform_fee).toFixed(2)}</td>
                    <td className="px-5 py-3.5 font-bold text-emerald-600">
                      ₹{Number(p.teacher_payout).toFixed(2)}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      {p.status === "paid" || p.status === "refunded" ? (
                        <a
                          href={`/api/payments/${p.id}/receipt`}
                          className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-cyan-400"
                        >
                          <Download className="h-3.5 w-3.5" /> Slip
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Refund Adjustments & Payout History Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-base font-bold">Refund Adjustments</h2>
          {refunds.length === 0 ? (
            <p className="text-xs text-slate-500">No refund requests recorded against your sessions.</p>
          ) : (
            <div className="space-y-2">
              {refunds.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-xl bg-[#F0F7FF] p-3 text-xs dark:bg-slate-950"
                >
                  <div>
                    <div className="font-semibold text-rose-600">-₹{Number(r.amount).toFixed(2)}</div>
                    <div className="text-[11px] text-slate-500">{r.reason || "Session cancellation refund"}</div>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-base font-bold">Payout History</h2>
          {payouts.length === 0 ? (
            <p className="text-xs text-slate-500">No payouts disbursed yet. Eligible balance transfers appear here.</p>
          ) : (
            <div className="space-y-2">
              {payouts.map((po) => (
                <div
                  key={po.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F0F7FF] p-3 text-xs dark:bg-slate-950"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">
                      ₹{Number(po.amount).toFixed(2)} {po.currency || "INR"}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {po.period_start} to {po.period_end}
                      {po.reference_code ? ` • Ref: ${po.reference_code}` : ""}
                    </div>
                  </div>
                  <StatusBadge status={po.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
