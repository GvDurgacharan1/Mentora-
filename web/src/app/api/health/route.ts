import { NextResponse } from "next/server";
import { getFirebaseConfig } from "@/lib/env";
import { getAdminDb } from "@/lib/firebase/admin";

export async function GET() {
  const cfg = getFirebaseConfig();
  const db = getAdminDb();

  return NextResponse.json({
    ok: true,
    service: "mentora-web",
    backend: "firebase",
    projectId: cfg.projectId,
    firebaseClientConfigured: cfg.isClientConfigured,
    firebaseAdminConfigured: Boolean(db),
    usingEmulator: cfg.usingEmulator,
    timestamp: new Date().toISOString(),
  });
}
