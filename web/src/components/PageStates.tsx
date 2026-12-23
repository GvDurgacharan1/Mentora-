import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

export function PageLoadingSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div className="animate-pulse space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded-xl bg-blue-100/80 dark:bg-slate-800" />
          <div className="h-4 w-80 max-w-full rounded-lg bg-slate-200/70 dark:bg-slate-800/70" />
        </div>
        <div className="h-10 w-36 rounded-xl bg-blue-100/80 dark:bg-slate-800" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: cards }).map((_, i) => (
          <div
            key={i}
            className="h-32 rounded-2xl border border-blue-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="h-10 w-10 rounded-xl bg-blue-100/80 dark:bg-slate-800" />
            <div className="mt-4 h-6 w-20 rounded-lg bg-slate-200/80 dark:bg-slate-800" />
            <div className="mt-2 h-3 w-28 rounded bg-slate-100 dark:bg-slate-800/60" />
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-64 rounded-2xl border border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900" />
        <div className="h-64 rounded-2xl border border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </div>
    </div>
  );
}

export function PageErrorState({
  title = "Something went wrong",
  message,
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="mx-auto my-8 max-w-xl rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm dark:border-red-900/60 dark:bg-slate-900">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h2 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h2>
      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
        {message || "We encountered an unexpected error loading this workspace view."}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-blue-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Try Again
        </button>
      )}
    </div>
  );
}
