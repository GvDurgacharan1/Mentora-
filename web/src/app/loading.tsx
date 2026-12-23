import React from "react";
import { PageLoadingSkeleton } from "@/components/PageStates";

export default function PublicLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <PageLoadingSkeleton cards={4} />
    </div>
  );
}
