import React from "react";
import { AlertTriangle } from "lucide-react";

export function SetupBanner() {
  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
      <div className="mx-auto flex max-w-7xl items-center gap-2.5">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>
          <strong>Firebase credentials not configured:</strong> Copy{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs dark:bg-amber-900">
            web/.env.example
          </code>{" "}
          to <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs dark:bg-amber-900">.env.local</code> with your{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs dark:bg-amber-900">mentora-883e8</code> keys (or start Firebase Emulators) and restart the server.
        </span>
      </div>
    </div>
  );
}
