import { NextResponse } from "next/server";
import { requireActiveAdmin } from "@/lib/auth/adminApi";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  createTeacherPayoutAtomic,
  DomainTransactionError,
  processRefundAtomic,
} from "@/lib/firebase/transactions";

export async function POST(request: Request) {
  const auth = await requireActiveAdmin(request);
  if (!auth.ok) return auth.response;

  const { db, adminProfile } = auth;

  try {
    const body = await request.json();
    const { action } = body;
    const now = new Date().toISOString();

    if (action === "complaint_update") {
      const { complaintId, status, resolutionNotes } = body;
      if (!complaintId || !["investigating", "resolved", "dismissed"].includes(status)) {
        return NextResponse.json({ error: "Valid complaintId and status required" }, { status: 400 });
      }
      const compRef = db.collection(COLLECTIONS.COMPLAINTS).doc(String(complaintId));
      const snap = await compRef.get();
      if (!snap.exists) return NextResponse.json({ error: "Complaint not found" }, { status: 404 });

      const compData = snap.data()!;
      const patch = {
        status,
        resolution_notes: String(resolutionNotes || `Marked ${status} by admin`).trim(),
        assigned_admin_id: adminProfile.id,
        resolved_at: status === "resolved" ? now : null,
      };
      await compRef.update(patch);

      if (compData.reporter_id) {
        const reporterSnap = await db.collection(COLLECTIONS.PROFILES).doc(String(compData.reporter_id)).get();
        const reporterRole = String(reporterSnap.data()?.role || "");
        const supportUrl =
          reporterRole === "teacher"
            ? "/teacher/support"
            : reporterRole === "student"
              ? "/student/support"
              : "/contact";
        const nRef = db.collection(COLLECTIONS.NOTIFICATIONS).doc();
        await nRef.set({
          id: nRef.id,
          user_id: compData.reporter_id,
          title: `Support Case Update: ${String(status).toUpperCase()}`,
          body: patch.resolution_notes || `Your complaint "${compData.subject}" is now ${status}.`,
          type: "system",
          action_url: supportUrl,
          is_read: false,
          created_at: now,
        });
      }

      const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
      await aRef.set({
        id: aRef.id,
        actor_id: adminProfile.id,
        actor_role: "admin",
        action: `complaint.${status}`,
        entity_type: "complaint",
        entity_id: String(complaintId),
        new_data: { status, resolution_notes: patch.resolution_notes },
        created_at: now,
      });

      return NextResponse.json({ ok: true, complaint: { id: snap.id, ...compData, ...patch } });
    }

    if (action === "review_moderate") {
      const { reviewId, isHidden, moderationNotes = "" } = body;
      if (!reviewId || typeof isHidden !== "boolean") {
        return NextResponse.json({ error: "reviewId and isHidden boolean required" }, { status: 400 });
      }
      const revRef = db.collection(COLLECTIONS.REVIEWS).doc(String(reviewId));
      const snap = await revRef.get();
      if (!snap.exists) return NextResponse.json({ error: "Review not found" }, { status: 404 });

      await revRef.update({ is_hidden: isHidden, is_moderated: true, updated_at: now });

      // Recompute teacher rating excluding hidden reviews
      const teacherId = String(snap.data()!.teacher_id);
      const tRevs = await db
        .collection(COLLECTIONS.REVIEWS)
        .where("teacher_id", "==", teacherId)
        .where("is_hidden", "==", false)
        .get();
      const ratings = tRevs.docs.map((d) => Number(d.data().rating || 0));
      const avg =
        ratings.length > 0
          ? Number((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2))
          : 0;
      await db.collection(COLLECTIONS.TEACHER_PROFILES).doc(teacherId).update({
        rating_avg: avg,
        review_count: ratings.length,
        updated_at: now,
      });

      const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
      await aRef.set({
        id: aRef.id,
        actor_id: adminProfile.id,
        actor_role: "admin",
        action: isHidden ? "review.hidden" : "review.restored",
        entity_type: "review",
        entity_id: String(reviewId),
        new_data: { is_hidden: isHidden, notes: String(moderationNotes || "") },
        created_at: now,
      });

      return NextResponse.json({
        ok: true,
        review: { id: snap.id, ...snap.data(), is_hidden: isHidden, is_moderated: true },
      });
    }

    if (action === "announcement_create") {
      const { title, body: msgBody, targetRole = "all", isPublished = true } = body;
      if (!title || !msgBody) {
        return NextResponse.json({ error: "Announcement title and body are required" }, { status: 400 });
      }
      const safeTarget = ["all", "student", "teacher"].includes(targetRole) ? targetRole : "all";
      const ref = db.collection(COLLECTIONS.ANNOUNCEMENTS).doc();
      const doc = {
        id: ref.id,
        title: String(title).trim(),
        body: String(msgBody).trim(),
        target_role: safeTarget,
        published_by: adminProfile.id,
        is_published: Boolean(isPublished),
        created_at: now,
      };
      await ref.set(doc);

      const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
      await aRef.set({
        id: aRef.id,
        actor_id: adminProfile.id,
        actor_role: "admin",
        action: "announcement.published",
        entity_type: "announcement",
        entity_id: ref.id,
        new_data: { title: doc.title, target_role: safeTarget },
        created_at: now,
      });

      return NextResponse.json({ ok: true, announcement: doc });
    }

    if (action === "announcement_update") {
      const { id, title, body: msgBody, targetRole, isPublished } = body;
      if (!id) return NextResponse.json({ error: "Announcement id required" }, { status: 400 });
      const patch: Record<string, unknown> = { updated_at: now };
      if (typeof title === "string" && title.trim()) patch.title = title.trim();
      if (typeof msgBody === "string" && msgBody.trim()) patch.body = msgBody.trim();
      if (["all", "student", "teacher"].includes(targetRole)) patch.target_role = targetRole;
      if (typeof isPublished === "boolean") patch.is_published = isPublished;

      const ref = db.collection(COLLECTIONS.ANNOUNCEMENTS).doc(String(id));
      await ref.update(patch);
      const updated = await ref.get();

      const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
      await aRef.set({
        id: aRef.id,
        actor_id: adminProfile.id,
        actor_role: "admin",
        action: "announcement.updated",
        entity_type: "announcement",
        entity_id: String(id),
        new_data: patch,
        created_at: now,
      });

      return NextResponse.json({ ok: true, announcement: { id: updated.id, ...updated.data() } });
    }

    if (action === "announcement_delete") {
      const { id } = body;
      if (!id) return NextResponse.json({ error: "Announcement id required" }, { status: 400 });
      await db.collection(COLLECTIONS.ANNOUNCEMENTS).doc(String(id)).delete();

      const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
      await aRef.set({
        id: aRef.id,
        actor_id: adminProfile.id,
        actor_role: "admin",
        action: "announcement.deleted",
        entity_type: "announcement",
        entity_id: String(id),
        new_data: null,
        created_at: now,
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "setting_update") {
      const { key, value, description } = body;
      if (!key || value === undefined) {
        return NextResponse.json({ error: "Setting key and value are required" }, { status: 400 });
      }

      const keyStr = String(key).trim();
      const payload: Record<string, unknown> = {
        key: keyStr,
        value,
        updated_by: adminProfile.id,
        updated_at: now,
      };
      if (typeof description === "string") payload.description = description;

      await db.collection(COLLECTIONS.SYSTEM_SETTINGS).doc(keyStr).set(payload, { merge: true });

      const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
      await aRef.set({
        id: aRef.id,
        actor_id: adminProfile.id,
        actor_role: "admin",
        action: "system_setting.updated",
        entity_type: "system_settings",
        entity_id: keyStr,
        new_data: typeof value === "object" && value !== null ? (value as Record<string, unknown>) : { value },
        created_at: now,
      });

      return NextResponse.json({ ok: true, setting: payload });
    }

    if (action === "commission_update") {
      const { teacherId, commissionRate } = body;
      const rateVal = Math.min(80, Math.max(0, Number(commissionRate)));
      if (!teacherId || Number.isNaN(rateVal)) {
        return NextResponse.json({ error: "Valid teacherId and commissionRate (0-80) required" }, { status: 400 });
      }
      const tpRef = db.collection(COLLECTIONS.TEACHER_PROFILES).doc(String(teacherId));
      await tpRef.update({ commission_rate: rateVal, updated_at: now });
      const snap = await tpRef.get();

      const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
      await aRef.set({
        id: aRef.id,
        actor_id: adminProfile.id,
        actor_role: "admin",
        action: "teacher.commission_updated",
        entity_type: "teacher_profile",
        entity_id: String(teacherId),
        new_data: { commission_rate: rateVal },
        created_at: now,
      });

      return NextResponse.json({ ok: true, teacherProfile: { id: snap.id, ...snap.data() } });
    }

    if (action === "commission_bulk") {
      const rateVal = Math.min(80, Math.max(0, Number(body.commissionRate)));
      if (Number.isNaN(rateVal)) {
        return NextResponse.json({ error: "Valid global commissionRate (0-80) required" }, { status: 400 });
      }
      const snap = await db.collection(COLLECTIONS.TEACHER_PROFILES).get();
      const batch = db.batch();
      snap.docs.forEach((doc) => {
        batch.update(doc.ref, { commission_rate: rateVal, updated_at: now });
      });
      await batch.commit();

      const aRef = db.collection(COLLECTIONS.AUDIT_LOGS).doc();
      await aRef.set({
        id: aRef.id,
        actor_id: adminProfile.id,
        actor_role: "admin",
        action: "teacher.commission_bulk_updated",
        entity_type: "teacher_profile",
        entity_id: null,
        new_data: { commission_rate: rateVal },
        created_at: now,
      });

      return NextResponse.json({ ok: true, commissionRate: rateVal });
    }

    if (action === "payout_disburse") {
      const { teacherId, referenceCode, currency, amount, periodStart, periodEnd } = body;
      const parsedAmount =
        amount !== undefined && amount !== null && amount !== "" ? Number(amount) : undefined;
      const payout = await createTeacherPayoutAtomic(db, {
        teacherId: String(teacherId),
        adminId: adminProfile.id,
        referenceCode: referenceCode ? String(referenceCode) : undefined,
        currency: currency ? String(currency) : "INR",
        amount: parsedAmount,
        periodStart: periodStart ? String(periodStart) : undefined,
        periodEnd: periodEnd ? String(periodEnd) : undefined,
      });
      return NextResponse.json({ ok: true, payout });
    }

    if (action === "refund_process") {
      const { refundId, approve } = body;
      const refund = await processRefundAtomic(db, {
        refundId: String(refundId),
        adminId: adminProfile.id,
        status: approve ? "approved" : "rejected",
      });
      let payment: Record<string, unknown> | null = null;
      if (refund && typeof refund === "object" && "payment_id" in refund && refund.payment_id) {
        const paySnap = await db.collection(COLLECTIONS.PAYMENTS).doc(String(refund.payment_id)).get();
        if (paySnap.exists) {
          payment = paySnap.data() ?? null;
        }
      }
      return NextResponse.json({ ok: true, refund, payment });
    }

    return NextResponse.json({ error: "Unsupported admin operation" }, { status: 400 });
  } catch (err) {
    if (err instanceof DomainTransactionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json({ error: "Invalid admin operation payload" }, { status: 400 });
  }
}
