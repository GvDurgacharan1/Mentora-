export function PortalLoading() {
  return (
    <div aria-label="Loading page" className="space-y-5 animate-pulse">
      <div className="h-8 w-56 rounded-lg bg-blue-100 dark:bg-slate-800" />
      <div className="h-4 w-80 max-w-full rounded bg-blue-50 dark:bg-slate-800/70" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => <div key={item} className="h-28 rounded-2xl border border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900" />)}
      </div>
      <div className="h-64 rounded-2xl border border-blue-100 bg-white dark:border-slate-800 dark:bg-slate-900" />
    </div>
  );
}
