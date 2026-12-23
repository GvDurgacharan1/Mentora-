"use client";

import React from "react";
import { PageErrorState } from "@/components/PageStates";

export default function TeacherPortalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <PageErrorState
      title="Teacher Portal Error"
      message={error.message || "Could not load this educator workspace screen."}
      onRetry={reset}
    />
  );
}
