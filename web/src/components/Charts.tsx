import React from "react";

export interface BarDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  hint?: string;
}

/**
 * Clean, responsive SaaS bar chart built with pure semantic HTML/SVG so it works
 * cleanly across SSR Server Components, light/dark modes, and all screen sizes.
 */
export function MetricBarChart({
  title,
  subtitle,
  data,
  primaryLabel = "Primary",
  secondaryLabel,
  valuePrefix = "",
  valueSuffix = "",
}: {
  title: string;
  subtitle?: string;
  data: BarDatum[];
  primaryLabel?: string;
  secondaryLabel?: string;
  valuePrefix?: string;
  valueSuffix?: string;
}) {
  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.value, d.secondaryValue ?? 0))
  );

  return (
    <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-3 text-[11px] font-semibold">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="h-2.5 w-2.5 rounded-full bg-gradient-to-t from-blue-700 to-cyan-500" />
            {primaryLabel}
          </span>
          {secondaryLabel && (
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className="h-2.5 w-2.5 rounded-full bg-purple-500" />
              {secondaryLabel}
            </span>
          )}
        </div>
      </div>

      {data.length === 0 ? (
        <div className="flex h-40 items-center justify-center rounded-xl bg-[#F0F7FF]/60 text-xs text-slate-500 dark:bg-slate-950/60">
          No chart activity recorded yet.
        </div>
      ) : (
        <div className="grid h-44 items-end gap-2.5 pt-4" style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))` }}>
          {data.map((d) => {
            const h1 = Math.max(6, Math.round((d.value / maxVal) * 100));
            const h2 =
              d.secondaryValue !== undefined
                ? Math.max(4, Math.round((d.secondaryValue / maxVal) * 100))
                : null;
            return (
              <div key={d.label} className="group flex h-full flex-col items-center justify-end gap-2">
                <div className="text-[10px] font-bold text-slate-500 opacity-0 transition group-hover:opacity-100 dark:text-slate-300">
                  {valuePrefix}
                  {d.value}
                  {valueSuffix}
                </div>
                <div className="flex h-28 w-full items-end justify-center gap-1">
                  <div
                    title={`${d.label}: ${valuePrefix}${d.value}${valueSuffix}`}
                    className="w-full max-w-[26px] rounded-t-lg bg-gradient-to-t from-blue-800 via-blue-600 to-cyan-400 transition-all duration-300 group-hover:opacity-90"
                    style={{ height: `${h1}%` }}
                  />
                  {h2 !== null && (
                    <div
                      title={`${d.label} (${secondaryLabel}): ${valuePrefix}${d.secondaryValue}${valueSuffix}`}
                      className="w-full max-w-[16px] rounded-t-lg bg-gradient-to-t from-purple-700 to-purple-400 transition-all duration-300"
                      style={{ height: `${h2}%` }}
                    />
                  )}
                </div>
                <span className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {d.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export function DistributionDonutChart({
  title,
  subtitle,
  segments,
}: {
  title: string;
  subtitle?: string;
  segments: DonutSegment[];
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let accumulated = 0;

  return (
    <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-6">
        <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
          <svg viewBox="0 0 100 100" className="h-28 w-28 -rotate-90">
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="12"
              className="text-slate-100 dark:text-slate-800"
            />
            {total > 0 &&
              segments.map((seg) => {
                if (seg.value <= 0) return null;
                const pct = seg.value / total;
                const dash = pct * circumference;
                const offset = -accumulated * circumference;
                accumulated += pct;
                return (
                  <circle
                    key={seg.label}
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="12"
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={offset}
                    strokeLinecap="round"
                  />
                );
              })}
          </svg>
          <div className="absolute text-center">
            <div className="text-lg font-extrabold text-slate-900 dark:text-white">{total}</div>
            <div className="text-[10px] font-medium text-slate-500">Total</div>
          </div>
        </div>

        <div className="flex-1 space-y-2">
          {segments.length === 0 || total === 0 ? (
            <p className="text-xs text-slate-500">No records to display yet.</p>
          ) : (
            segments.map((seg) => (
              <div key={seg.label} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
                  <span className="capitalize">{seg.label.replace(/_/g, " ")}</span>
                </span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {seg.value} ({Math.round((seg.value / total) * 100)}%)
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
