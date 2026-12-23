"use client";

import React, { useMemo, useState } from "react";
import { Download, Search, ShieldCheck, Wallet } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { summarizeTeacherEarnings } from "@/lib/payments/providers";
import type { Payment, PayoutRecord, TeacherProfile, TransactionLog } from "@/types/database";

interface RefundRow {
  id: string;
  payment_id: string;
  booking_id: string;
  amount: number;
  reason: string;
  status: string;
  created_at: string;
}

export function AdminPaymentsClient({
  initialPayments,
  initialRefunds,
  initialPayouts,
  teachers,
  completedBookingIds,
  transactionLogs,
}: {
  initialPayments: Payment[];
  initialRefunds: RefundRow[];
  initialPayouts: PayoutRecord[];
  teachers: TeacherProfile[];
  completedBookingIds: string[];
  transactionLogs: TransactionLog[];
}) {
  const [payments, setPayments] = useState(initialPayments);
  const [refunds, setRefunds] = useState(initialRefunds);
  const [payouts, setPayouts] = useState(initialPayouts);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [providerFilter, setProviderFilter] = useState<string>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [selectedTeacherId, setSelectedTeacherId] = useState(teachers[0]?.id ?? "");
  const [payoutAmount, setPayoutAmount] = useState("");
  const [periodStart, setPeriodStart] = useState(() =>
    new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)
  );
  const [periodEnd, setPeriodEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [referenceCode, setReferenceCode] = useState("");

  const completedSet = useMemo(() => new Set(completedBookingIds), [completedBookingIds]);

  const teacherBalances = useMemo(() => {
    const map = new Map<string, ReturnType<typeof summarizeTeacherEarnings>>();
    for (const t of teachers) {
      const tPayments = payments.filter((p) => p.teacher_id === t.id);
      const tPaymentIds = new Set(tPayments.map((p) => p.id));
      const tRefunds = refunds.filter((r) => tPaymentIds.has(r.payment_id) && r.status === "processed");
      const tPayouts = payouts.filter((po) => po.teacher_id === t.id);
      map.set(t.id, summarizeTeacherEarnings(tPayments, completedSet, tRefunds, tPayouts));
    }
    return map;
  }, [completedSet, payments, payouts, refunds, teachers]);

  const activeTeacherBalance = teacherBalances.get(selectedTeacherId)?.availableBalance ?? 0;

  const filteredPayments = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (providerFilter !== "all" && p.provider !== providerFilter) return false;
      if (!q) return true;
      return (
        (p.receipt_number ?? "").toLowerCase().includes(q) ||
        (p.provider_payment_id ?? "").toLowerCase().includes(q) ||
        (p.bookings?.booking_ref ?? "").toLowerCase().includes(q) ||
        (p.failure_reason ?? "").toLowerCase().includes(q)
      );
    });
  }, [payments, providerFilter, query, statusFilter]);

  const totals = useMemo(() => {
    const paid = payments.filter((p) => p.status === "paid");
    const failed = payments.filter((p) => p.status === "failed");
    const pendingRefunds = refunds.filter((r) => r.status === "pending");
    return {
      paidVolume: paid.reduce((s, p) => s + Number(p.amount), 0),
      paidCount: paid.length,
      failedCount: failed.length,
      pendingRefundCount: pendingRefunds.length,
      payoutVolume: payouts
        .filter((po) => po.status === "paid")
        .reduce((s, po) => s + Number(po.amount), 0),
    };
  }, [payments, payouts, refunds]);

  const processRefund = async (refund: RefundRow, approve: boolean) => {
    setBusyId(refund.id);
    setBanner(null);

    const res = await fetch("/api/admin/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "refund_process",
        refundId: refund.id,
        approve,
      }),
    });
    const data = await res.json();

    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Refund update failed" });
    } else {
      const updatedRefund = data?.refund as RefundRow | undefined;
      const updatedPay = data?.payment as Payment | undefined;
      if (updatedRefund) {
        setRefunds((prev) => prev.map((r) => (r.id === refund.id ? updatedRefund : r)));
      }
      if (updatedPay) {
        setPayments((prev) => prev.map((p) => (p.id === updatedPay.id ? { ...p, ...updatedPay } : p)));
      }
      setBanner({
        type: "ok",
        text: approve ? "Refund processed & ledger updated." : "Refund request declined.",
      });
    }
    setBusyId(null);
  };

  const disbursePayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeacherId) return;
    const amt = Number(payoutAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setBanner({ type: "err", text: "Enter a valid positive payout amount." });
      return;
    }

    setBusyId("payout-submit");
    setBanner(null);
    const res = await fetch("/api/admin/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "payout_disburse",
        teacherId: selectedTeacherId,
        amount: amt,
        periodStart,
        periodEnd,
        referenceCode: referenceCode.trim() || null,
      }),
    });
    const data = await res.json();

    if (!res.ok) {
      setBanner({ type: "err", text: data.error || "Could not disburse payout" });
    } else if (data.payout) {
      setPayouts((prev) => [data.payout as PayoutRecord, ...prev]);
      setPayoutAmount("");
      setReferenceCode("");
      setBanner({
        type: "ok",
        text: `Payout disbursed (₹${Number((data.payout as PayoutRecord).amount).toFixed(2)}). Teacher notified.`,
      });
    }
    setBusyId(null);
  };

  return (
    <div className="space-y-6">
      {/* Admin KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Captured Volume</div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600">
            ₹{totals.paidVolume.toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-400">{totals.paidCount} successful checkout(s)</div>
        </div>
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Failed Checkouts</div>
          <div className="mt-1 text-2xl font-extrabold text-rose-600">{totals.failedCount}</div>
          <div className="text-[11px] text-slate-400">Logged with failure diagnostics</div>
        </div>
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Pending Refund Queue</div>
          <div className="mt-1 text-2xl font-extrabold text-amber-600">{totals.pendingRefundCount}</div>
          <div className="text-[11px] text-slate-400">{refunds.length} total refund records</div>
        </div>
        <div className="rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Disbursed Payouts</div>
          <div className="mt-1 text-2xl font-extrabold text-blue-700 dark:text-cyan-400">
            ₹{totals.payoutVolume.toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-400">{payouts.length} transfer record(s)</div>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium ${
            banner.type === "ok"
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              : "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Search, Filters, Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Receipt, booking ref, provider ID..."
              className="rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="all">All Statuses</option>
            <option value="paid">Paid</option>
            <option value="failed">Failed</option>
            <option value="pending">Pending</option>
            <option value="refunded">Refunded</option>
            <option value="partially_refunded">Partially Refunded</option>
          </select>
          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="all">All Providers</option>
            <option value="razorpay">Razorpay</option>
            <option value="stripe">Stripe</option>
            <option value="sandbox">Sandbox</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/api/admin/reports/export?type=revenue&format=pdf"
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
          >
            <Download className="h-3.5 w-3.5" /> Export PDF
          </a>
          <a
            href="/api/admin/reports/export?type=revenue&format=xlsx"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800"
          >
            <Download className="h-3.5 w-3.5" /> Export Excel
          </a>
        </div>
      </div>

      {/* All Transactions Table */}
      <div className="overflow-x-auto rounded-2xl border border-blue-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 text-xs uppercase text-slate-500 dark:border-slate-800">
            <tr>
              <th className="px-5 py-3.5">Date &amp; Receipt</th>
              <th className="px-5 py-3.5">Booking</th>
              <th className="px-5 py-3.5">Provider / Method</th>
              <th className="px-5 py-3.5">Amount</th>
              <th className="px-5 py-3.5">Commission / Net</th>
              <th className="px-5 py-3.5">Verification &amp; Status</th>
              <th className="px-5 py-3.5">Slip</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredPayments.map((p) => (
              <tr key={p.id}>
                <td className="px-5 py-3.5 text-xs">
                  <div className="font-semibold">{new Date(p.created_at).toLocaleDateString()}</div>
                  <div className="font-mono text-[11px] text-slate-400">
                    {p.receipt_number || p.id.slice(0, 8).toUpperCase()}
                  </div>
                </td>
                <td className="px-5 py-3.5 font-mono text-xs">
                  {p.bookings?.booking_ref || p.booking_id.slice(0, 8)}
                </td>
                <td className="px-5 py-3.5 text-xs capitalize">
                  <div>{p.provider} ({p.payment_method || "card"})</div>
                  {p.provider_payment_id && (
                    <div className="font-mono text-[10px] text-slate-400">{p.provider_payment_id}</div>
                  )}
                </td>
                <td className="px-5 py-3.5 font-bold">₹{Number(p.amount).toFixed(2)}</td>
                <td className="px-5 py-3.5 text-xs">
                  <div>Fee: ₹{Number(p.platform_fee).toFixed(2)}</div>
                  <div className="text-emerald-600">Net: ₹{Number(p.teacher_payout).toFixed(2)}</div>
                </td>
                <td className="px-5 py-3.5 space-y-1">
                  <StatusBadge status={p.status} />
                  {p.verified_via && (
                    <div className="text-[10px] text-slate-400">via {p.verified_via}</div>
                  )}
                  {p.failure_reason && (
                    <div className="text-[10px] font-medium text-rose-600">{p.failure_reason}</div>
                  )}
                </td>
                <td className="px-5 py-3.5 text-xs">
                  {p.status === "paid" || p.status === "refunded" ? (
                    <a
                      href={`/api/payments/${p.id}/receipt`}
                      className="font-semibold text-blue-700 hover:underline dark:text-cyan-400"
                    >
                      Receipt
                    </a>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Refund Queue + Teacher Payouts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold">Refund Requests ({refunds.length})</h2>
          {refunds.length === 0 ? (
            <p className="text-sm text-slate-500">No pending or historical refund requests.</p>
          ) : (
            refunds.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-4 dark:border-slate-800"
              >
                <div>
                  <div className="text-sm font-bold">
                    ₹{Number(r.amount).toFixed(2)} — {r.reason}
                  </div>
                  <div className="text-xs text-slate-500">
                    {new Date(r.created_at).toLocaleString()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={r.status} />
                  {r.status === "pending" && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => processRefund(r, true)}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        Approve &amp; Refund
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => processRefund(r, false)}
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Teacher Payout Management */}
        <div className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Wallet className="h-5 w-5 text-blue-700 dark:text-cyan-400" /> Manage Teacher Payouts
          </h2>

          <form onSubmit={disbursePayout} className="space-y-3 rounded-xl bg-[#F0F7FF] p-4 dark:bg-slate-950">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                Select Educator
              </label>
              <select
                value={selectedTeacherId}
                onChange={(e) => setSelectedTeacherId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                {teachers.map((t) => {
                  const bal = teacherBalances.get(t.id)?.availableBalance ?? 0;
                  return (
                    <option key={t.id} value={t.id}>
                      {t.profiles?.full_name || t.profiles?.email} — Available: ₹{bal.toFixed(2)}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Amount (Max ₹{activeTeacherBalance.toFixed(2)})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={activeTeacherBalance > 0 ? activeTeacherBalance : undefined}
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  placeholder={activeTeacherBalance.toFixed(2)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Period Start
                </label>
                <input
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Period End
                </label>
                <input
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                placeholder="Transfer Reference (optional, auto-generated if empty)"
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="submit"
                disabled={busyId === "payout-submit" || activeTeacherBalance <= 0}
                className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {busyId === "payout-submit" ? "Disbursing..." : "Disburse Payout"}
              </button>
            </div>
          </form>

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {payouts.map((po) => {
              const teacher = teachers.find((t) => t.id === po.teacher_id);
              return (
                <div
                  key={po.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 p-3 text-xs dark:border-slate-800"
                >
                  <div>
                    <div className="font-bold">
                      {teacher?.profiles?.full_name || "Educator"} — ₹{Number(po.amount).toFixed(2)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {po.period_start} to {po.period_end} • {po.reference_code || po.id.slice(0, 8)}
                    </div>
                  </div>
                  <StatusBadge status={po.status} />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Immutable Transaction Audit Trail */}
      <div className="space-y-3 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <ShieldCheck className="h-5 w-5 text-emerald-600" /> Immutable Transaction Audit Ledger
          </h2>
          <span className="text-xs text-slate-400">Append-only database trigger enforced</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 uppercase text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2 pr-4">Timestamp</th>
                <th className="py-2 pr-4">Event</th>
                <th className="py-2 pr-4">Provider</th>
                <th className="py-2 pr-4">Amount</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2">Idempotency / Ref</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {transactionLogs.slice(0, 25).map((log) => (
                <tr key={log.id}>
                  <td className="py-2 pr-4 text-slate-500">
                    {new Date(log.created_at).toLocaleString()}
                  </td>
                  <td className="py-2 pr-4 font-mono font-semibold">{log.event_type}</td>
                  <td className="py-2 pr-4 capitalize">
                    {log.provider} {log.payment_method ? `(${log.payment_method})` : ""}
                  </td>
                  <td className="py-2 pr-4 font-bold">
                    {Number(log.amount).toFixed(2)} {log.currency}
                  </td>
                  <td className="py-2 pr-4">
                    <StatusBadge status={log.status} />
                  </td>
                  <td className="py-2 font-mono text-[11px] text-slate-400">
                    {log.provider_reference || log.idempotency_key || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
