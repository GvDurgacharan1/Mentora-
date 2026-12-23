"use client";

import React from "react";
import { PageErrorState } from "@/components/PageStates";

export default function StudentPortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <PageErrorState
      title="Student Portal Error"
      message={error.message || "Could not load this student workspace screen."}
      onRetry={reset}
    />
  );
}
