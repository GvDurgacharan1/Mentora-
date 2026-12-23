import { NextResponse } from "next/server";
import { requireActiveAdmin } from "@/lib/auth/adminApi";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { createPrivateStorageSignedUrl } from "@/lib/firebase/session";

const ALLOWED_PREFIXES = new Set([
  "teacher-documents",
  "learning-materials",
  "class-materials",
  "chat-attachments",
  "assignment-submissions",
]);

export async function GET(request: Request) {
  const auth = await requireActiveAdmin(request);
  if (!auth.ok) return auth.response;

  const { db, adminProfile } = auth;
  const { searchParams } = new URL(request.url);
  const rawPath = (searchParams.get("path") || "").trim();
  const bucketPrefix = (searchParams.get("bucket") || "teacher-documents").trim();

  if (!rawPath || rawPath.includes("..") || rawPath.startsWith("/")) {
    return NextResponse.json({ error: "Invalid storage document path" }, { status: 400 });
  }
  if (!ALLOWED_PREFIXES.has(bucketPrefix)) {
    return NextResponse.json({ error: "Unsupported private storage folder" }, { status: 400 });
  }

  const normalizedPath = rawPath.startsWith(`${bucketPrefix}/`) ? rawPath : `${bucketPrefix}/${rawPath}`;
  const signedUrl = await createPrivateStorageSignedUrl(normalizedPath, 60);
  if (!signedUrl) {
    return NextResponse.json({ error: "Document unavailable in Firebase Storage" }, { status: 404 });
  }

  const auditRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
  await auditRef.set({
    id: auditRef.id,
    actor_id: adminProfile.id,
    actor_role: "admin",
    action: "document.accessed_by_admin",
    entity_type: "storage",
    entity_id: normalizedPath,
    new_data: { prefix: bucketPrefix },
    created_at: new Date().toISOString(),
  });

  return NextResponse.json({ signedUrl, expiresInSeconds: 60 });
}
