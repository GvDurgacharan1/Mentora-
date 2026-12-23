import { NextResponse } from "next/server";
import { requireActiveAdmin } from "@/lib/auth/adminApi";
import { COLLECTIONS } from "@/lib/firebase/collections";

export async function POST(request: Request) {
  const auth = await requireActiveAdmin(request);
  if (!auth.ok) return auth.response;

  const { db, adminProfile } = auth;
  try {
    const { name, category, description = "", iconName = "BookOpen", displayOrder = 0 } =
      await request.json();

    if (!name || !category) {
      return NextResponse.json({ error: "Subject name and category are required" }, { status: 400 });
    }

    const slug = String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const now = new Date().toISOString();

    const ref = db.collection(COLLECTIONS.SUBJECTS).doc();
    const subject = {
      id: ref.id,
      name: String(name).trim(),
      slug: `${slug}-${Date.now().toString(36).slice(-4)}`,
      category: String(category).trim(),
      description: String(description).trim(),
      icon_name: String(iconName).trim() || "BookOpen",
      display_order: Number(displayOrder) || 0,
      is_active: true,
      created_at: now,
    };

    await ref.set(subject);

    const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
    await aRef.set({
      id: aRef.id,
      actor_id: adminProfile.id,
      actor_role: "admin",
      action: "subject.created",
      entity_type: "subject",
      entity_id: ref.id,
      new_data: { name: subject.name, category: subject.category },
      created_at: now,
    });

    return NextResponse.json({ ok: true, subject });
  } catch {
    return NextResponse.json({ error: "Invalid subject payload" }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireActiveAdmin(request);
  if (!auth.ok) return auth.response;

  const { db, adminProfile } = auth;
  try {
    const body = await request.json();
    const id = String(body.id || "");
    if (!id) {
      return NextResponse.json({ error: "Subject id is required" }, { status: 400 });
    }

    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { updated_at: now };
    if (typeof body.name === "string" && body.name.trim()) patch.name = body.name.trim();
    if (typeof body.category === "string" && body.category.trim()) patch.category = body.category.trim();
    if (typeof body.description === "string") patch.description = body.description.trim();
    if (typeof body.iconName === "string" && body.iconName.trim()) patch.icon_name = body.iconName.trim();
    if (typeof body.isActive === "boolean") patch.is_active = body.isActive;
    if (typeof body.displayOrder === "number") patch.display_order = body.displayOrder;

    const ref = db.collection(COLLECTIONS.SUBJECTS).doc(id);
    await ref.update(patch);
    const snap = await ref.get();

    const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
    await aRef.set({
      id: aRef.id,
      actor_id: adminProfile.id,
      actor_role: "admin",
      action: body.isActive === false ? "subject.archived" : "subject.updated",
      entity_type: "subject",
      entity_id: id,
      new_data: patch,
      created_at: now,
    });

    return NextResponse.json({ ok: true, subject: { id: snap.id, ...snap.data() } });
  } catch {
    return NextResponse.json({ error: "Invalid subject update" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireActiveAdmin(request);
  if (!auth.ok) return auth.response;

  const { db, adminProfile } = auth;
  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") || "").trim();

  if (!id) {
    return NextResponse.json({ error: "Subject id query parameter required" }, { status: 400 });
  }

  const bookingCheck = await db
    .collection(COLLECTIONS.BOOKINGS)
    .where("subject_id", "==", id)
    .limit(1)
    .get();

  if (!bookingCheck.empty) {
    return NextResponse.json(
      { error: "Subject has historical bookings. Please archive (deactivate) it instead of deleting." },
      { status: 409 }
    );
  }

  await db.collection(COLLECTIONS.SUBJECTS).doc(id).delete();

  const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
  await aRef.set({
    id: aRef.id,
    actor_id: adminProfile.id,
    actor_role: "admin",
    action: "subject.deleted",
    entity_type: "subject",
    entity_id: id,
    new_data: null,
    created_at: new Date().toISOString(),
  });

  return NextResponse.json({ ok: true });
}
