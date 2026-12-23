"use client";

import React, { useMemo, useState } from "react";
import { Check, FilePlus2, FileText, History, X } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import type { Qualification, TeacherProfile, TeacherVerificationHistory } from "@/types/database";

const DOC_REQUEST_PRESETS = [
  "Government Photo ID",
  "Degree Certificate",
  "Teaching License",
  "Experience Letter",
];

export function AdminVerificationClient({
  initialTeachers,
  initialQualifications,
  initialHistory,
}: {
  initialTeachers: TeacherProfile[];
  initialQualifications: Qualification[];
  initialHistory: TeacherVerificationHistory[];
}) {
  const [teachers, setTeachers] = useState(initialTeachers);
  const [qualifications, setQualifications] = useState(initialQualifications);
  const [history, setHistory] = useState(initialHistory);
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [reqDocsMap, setReqDocsMap] = useState<Record<string, string[]>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const toggleDocRequest = (teacherId: string, doc: string) => {
    setReqDocsMap((prev) => {
      const curr = prev[teacherId] ?? [];
      const exists = curr.includes(doc);
      return {
        ...prev,
        [teacherId]: exists ? curr.filter((d) => d !== doc) : [...curr, doc],
      };
    });
  };

  const decideTeacher = async (
    teacherId: string,
    decision: "approved" | "rejected" | "documents_requested"
  ) => {
    setMsg(null);
    setErr(null);
    const reason = notesMap[teacherId]?.trim() || "";
    const reqDocs = reqDocsMap[teacherId] ?? [];

    if (["rejected", "documents_requested"].includes(decision) && !reason) {
      setErr("Enter clear review notes or required document details before submitting.");
      return;
    }

    setBusyId(teacherId);
    const res = await fetch("/api/admin/verify-teacher", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teacherId,
        decision,
        reason: reason || undefined,
        requestedDocuments: reqDocs,
      }),
    });
    const data = await res.json();
    setBusyId(null);

    if (!res.ok) {
      setErr(data.error || "Verification update failed");
      return;
    }

    const nextStatus = data.verificationStatus as TeacherProfile["verification_status"];
    setTeachers((prev) =>
      prev.map((t) =>
        t.id === teacherId
          ? {
              ...t,
              verification_status: nextStatus,
              rejection_reason: decision === "approved" ? null : reason,
            }
          : t
      )
    );
    if (data.historyItem) {
      setHistory((prev) => [data.historyItem as TeacherVerificationHistory, ...prev]);
    } else {
      setHistory((prev) => [
        {
          id: `local-${Date.now()}`,
          teacher_id: teacherId,
          admin_id: null,
          decision,
          notes: reason || "Approved by admin",
          requested_documents: reqDocs,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    }
    setMsg(`Educator status updated to ${nextStatus.replace("_", " ")}.`);
  };

  const decideQualification = async (qualId: string, decision: "approved" | "rejected") => {
    setBusyId(qualId);
    const res = await fetch("/api/admin/verify-teacher", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "decide_qualification",
        qualificationId: qualId,
        decision,
      }),
    });
    const data = await res.json();
    setBusyId(null);
    if (res.ok && data.qualification) {
      setQualifications((prev) =>
        prev.map((q) => (q.id === qualId ? { ...q, verification_status: decision } : q))
      );
      setMsg(`Credential marked ${decision}.`);
    } else {
      setErr(data.error || "Could not update credential");
    }
  };

  const openSecureDocument = async (path: string) => {
    setErr(null);
    const res = await fetch(
      `/api/admin/documents?path=${encodeURIComponent(path)}&bucket=teacher-documents`
    );
    const data = await res.json();
    if (!res.ok || !data.signedUrl) {
      setErr(data.error || "Could not generate verified signed document link");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const filteredTeachers = useMemo(() => {
    return teachers.filter((t) => {
      if (statusFilter === "pending") {
        return ["pending", "under_review"].includes(t.verification_status);
      }
      if (statusFilter === "approved") return t.verification_status === "approved";
      if (statusFilter === "rejected") return t.verification_status === "rejected";
      return true;
    });
  }, [statusFilter, teachers]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["all", `All (${teachers.length})`],
            [
              "pending",
              `Pending / Needs Docs (${teachers.filter((t) => ["pending", "under_review"].includes(t.verification_status)).length})`,
            ],
            ["approved", `Approved (${teachers.filter((t) => t.verification_status === "approved").length})`],
            ["rejected", `Rejected (${teachers.filter((t) => t.verification_status === "rejected").length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setStatusFilter(key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              statusFilter === key
                ? "bg-blue-700 text-white"
                : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {msg && (
        <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300">
          {err}
        </div>
      )}

      <div className="space-y-4">
        {filteredTeachers.map((t) => {
          const quals = qualifications.filter((q) => q.teacher_id === t.id);
          const teacherHistory = history.filter((h) => h.teacher_id === t.id);
          const selectedDocs = reqDocsMap[t.id] ?? [];

          return (
            <div
              key={t.id}
              className="space-y-4 rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold">
                      {t.profiles?.full_name || t.profiles?.email || t.id}
                    </span>
                    <StatusBadge status={t.verification_status} />
                  </div>
                  <div className="text-xs text-slate-500">
                    {t.primary_qualification || t.headline} • ₹{Number(t.hourly_rate).toFixed(0)}/hr •{" "}
                    {t.years_experience} yrs exp • {t.teaching_mode || "online"}
                  </div>
                  {t.rejection_reason && (
                    <div className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                      Latest feedback: {t.rejection_reason}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === t.id}
                    onClick={() => decideTeacher(t.id, "approved")}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === t.id}
                    onClick={() => decideTeacher(t.id, "documents_requested")}
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" /> Request Docs
                  </button>
                  <button
                    type="button"
                    disabled={busyId === t.id}
                    onClick={() => decideTeacher(t.id, "rejected")}
                    className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-3.5 py-2 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              </div>

              {/* Additional Document Checklist + Review Reason */}
              <div className="space-y-2 rounded-xl bg-[#F0F7FF] p-3.5 dark:bg-slate-950">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    Request documents:
                  </span>
                  {DOC_REQUEST_PRESETS.map((doc) => {
                    const checked = selectedDocs.includes(doc);
                    return (
                      <button
                        key={doc}
                        type="button"
                        onClick={() => toggleDocRequest(t.id, doc)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                          checked
                            ? "bg-amber-600 text-white"
                            : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        }`}
                      >
                        {doc}
                      </button>
                    );
                  })}
                </div>
                <input
                  value={notesMap[t.id] ?? ""}
                  onChange={(e) => setNotesMap((prev) => ({ ...prev, [t.id]: e.target.value }))}
                  placeholder="Review notes (required for Reject or Request Additional Docs)..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              {/* Qualifications & Secure Document Proxy */}
              {quals.length > 0 && (
                <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-500">Submitted Credentials</div>
                  {quals.map((q) => (
                    <div
                      key={q.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950"
                    >
                      <div>
                        <strong>{q.title}</strong> — {q.institution} ({q.year_obtained})
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={q.verification_status} />
                        {q.document_path && (
                          <button
                            type="button"
                            onClick={() => openSecureDocument(q.document_path!)}
                            className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                          >
                            <FileText className="h-3.5 w-3.5" /> View Secure Doc
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === q.id}
                          onClick={() => decideQualification(q.id, "approved")}
                          className="font-bold text-emerald-600 hover:underline"
                        >
                          Approve Doc
                        </button>
                        <button
                          type="button"
                          disabled={busyId === q.id}
                          onClick={() => decideQualification(q.id, "rejected")}
                          className="font-bold text-red-600 hover:underline"
                        >
                          Reject Doc
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Verification History Timeline */}
              {teacherHistory.length > 0 && (
                <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-500">
                    <History className="h-3.5 w-3.5" /> Verification History
                  </div>
                  {teacherHistory.map((h) => (
                    <div
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 dark:bg-slate-950"
                    >
                      <div>
                        <strong className="uppercase">{h.decision.replace("_", " ")}</strong> —{" "}
                        {h.notes}
                        {h.requested_documents?.length > 0 && (
                          <span className="ml-1 text-amber-600">
                            [{h.requested_documents.join(", ")}]
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {new Date(h.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
