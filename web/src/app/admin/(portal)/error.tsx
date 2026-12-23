"use client";

import React from "react";
import { PageErrorState } from "@/components/PageStates";

export default function AdminPortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <PageErrorState
      title="Admin Portal Error"
      message={error.message || "Could not load this administration screen."}
      onRetry={reset}
    />
  );
}
