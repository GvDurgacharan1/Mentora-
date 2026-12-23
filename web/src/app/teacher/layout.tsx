import React from "react";
import { PortalShell } from "@/components/PortalShell";
import { requireRole } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireRole(["teacher", "admin"]);

  return (
    <PortalShell profile={profile}>
      {children}
    </PortalShell>
  );
}
