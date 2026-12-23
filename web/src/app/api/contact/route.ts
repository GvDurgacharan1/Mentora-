import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getVerifiedServerSession } from "@/lib/firebase/session";

export async function POST(request: Request) {
  try {
    const raw = await request.json();
    const name = String(raw?.name ?? "").trim();
    const email = String(raw?.email ?? "").trim();
    const subject = String(raw?.subject ?? "").trim();
    const message = String(raw?.message ?? "").trim();

    if (!name || !email || !message) {
      return NextResponse.json({ error: "Name, email, and message are required." }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (name.length > 120 || email.length > 160 || subject.length > 200 || message.length > 5000) {
      return NextResponse.json(
        { error: "Contact inquiry exceeds maximum allowed field length (max 5000 characters)." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const session = await getVerifiedServerSession(request);
    const now = new Date().toISOString();

    if (db) {
      if (session.uid) {
        const ref = db.collection(COLLECTIONS.COMPLAINTS).doc();
        await ref.set({
          id: ref.id,
          reporter_id: session.uid,
          reported_user_id: null,
          booking_id: null,
          category: "other",
          subject: String(subject || `Contact inquiry from ${name}`).trim(),
          description: `${String(message).trim()}\n\nContact Email: ${String(email).trim()}`,
          status: "open",
          resolution_notes: null,
          created_at: now,
        });
      } else {
        const ref = db.collection(COLLECTIONS.CONTACT_MESSAGES).doc();
        await ref.set({
          id: ref.id,
          name: String(name).trim(),
          email: String(email).trim(),
          subject: String(subject || "General Inquiry").trim(),
          message: String(message).trim(),
          created_at: now,
        });
        const auditRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
        await auditRef.set({
          id: auditRef.id,
          actor_id: null,
          actor_role: "guest",
          action: "contact.inquiry",
          entity_type: "contact_message",
          entity_id: ref.id,
          new_data: { name: String(name).trim(), email: String(email).trim() },
          created_at: now,
        });
      }
    }

    return NextResponse.json({
      ok: true,
      message: "Thank you! Our academic support team received your message.",
    });
  } catch {
    return NextResponse.json({ error: "Failed to submit contact request" }, { status: 400 });
  }
}
