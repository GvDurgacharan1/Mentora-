"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { CreditCard, Download, RefreshCw, Search } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import type { Payment } from "@/types/database";

interface RefundRow {
  id: string;
  booking_id: string;
  amount: number;
  reason: string;
  status: string;
  provider_refund_id: string | null;
  created_at: string;
}

export function StudentPaymentsClient({
  payments,
  refunds,
}: {
  payments: Payment[];
  refunds: RefundRow[];
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (q) {
        const hay = [
          p.receipt_number ?? "",
          p.provider_payment_id ?? "",
          p.provider,
          p.payment_method ?? "",
          p.bookings?.booking_ref ?? "",
          p.bookings?.subjects?.name ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [payments, search, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Search & Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search receipt #, booking ref, gateway..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(["all", "paid", "pending", "failed", "refunded"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold capitalize ${
                statusFilter === st
                  ? "bg-blue-700 text-white"
                  : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={CreditCard}
          title="No matching payments"
          description="Your session checkouts, Razorpay/Stripe payments, and receipts appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-blue-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 text-xs uppercase text-slate-500 dark:border-slate-800">
              <tr>
                <th className="px-5 py-3.5">Date</th>
                <th className="px-5 py-3.5">Receipt / Booking</th>
                <th className="px-5 py-3.5">Provider &amp; Method</th>
                <th className="px-5 py-3.5">Amount</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td className="px-5 py-3.5 text-xs">{new Date(p.created_at).toLocaleDateString()}</td>
                  <td className="px-5 py-3.5 text-xs">
                    <div className="font-mono font-bold">{p.receipt_number || p.id.slice(0, 8)}</div>
                    <div className="text-[11px] text-slate-500">
                      {p.bookings?.booking_ref || ""} {p.bookings?.subjects?.name ? `• ${p.bookings.subjects.name}` : ""}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-xs uppercase">
                    {p.provider} ({p.payment_method || "upi"})
                  </td>
                  <td className="px-5 py-3.5 font-bold">₹{Number(p.amount).toFixed(2)} {p.currency || "INR"}</td>
                  <td className="px-5 py-3.5">
                    <StatusBadge status={p.status} />
                    {p.failure_reason && p.status === "failed" && (
                      <div className="mt-1 max-w-48 text-[10px] text-red-600">{p.failure_reason}</div>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {p.status === "paid" || p.status === "refunded" || p.status === "partially_refunded" ? (
                      <a
                        href={`/api/payments/${p.id}/receipt`}
                        className="inline-flex items-center gap-1 rounded-xl border border-blue-200 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-cyan-300"
                      >
                        <Download className="h-3.5 w-3.5" /> Receipt
                      </a>
                    ) : (
                      <Link
                        href={`/student/checkout/${p.booking_id}`}
                        className="inline-flex items-center gap-1 rounded-xl bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> {p.status === "failed" ? "Retry Pay" : "Checkout"}
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Refund Statuses */}
      {refunds.length > 0 && (
        <div className="rounded-3xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-base font-extrabold">Refund Status History ({refunds.length})</h2>
          <div className="space-y-2.5">
            {refunds.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F0F7FF] p-3.5 text-xs dark:bg-slate-950">
                <div>
                  <span className="font-bold">₹{Number(r.amount).toFixed(2)}</span> — {r.reason}
                  {r.provider_refund_id && (
                    <span className="ml-2 font-mono text-[11px] text-slate-500">Ref: {r.provider_refund_id}</span>
                  )}
                </div>
                <StatusBadge status={r.status} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
