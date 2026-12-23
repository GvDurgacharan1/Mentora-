"use client";

import React from "react";
import { PageErrorState } from "@/components/PageStates";

export default function PublicError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16">
      <PageErrorState
        title="Unable to load page"
        message={error.message || "Please try refreshing the page."}
        onRetry={reset}
      />
    </div>
  );
}
