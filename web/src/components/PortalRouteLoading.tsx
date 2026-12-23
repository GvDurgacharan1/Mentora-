export function PortalRouteLoading() {
  return (
    <div aria-label="Loading page" role="status" className="space-y-6">
      <span className="sr-only">Loading page…</span>
      <div className="h-8 w-64 animate-pulse rounded-lg bg-blue-100 dark:bg-slate-800" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="h-28 animate-pulse rounded-2xl border border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900"
          />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-72 animate-pulse rounded-2xl border border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900" />
        <div className="h-72 animate-pulse rounded-2xl border border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </div>
    </div>
  );
}
