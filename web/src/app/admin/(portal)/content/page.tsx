import React from "react";
import { requireRole } from "@/lib/auth/guards";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getDocById, listCollection } from "@/lib/firebase/serverStore";
import { AdminContentClient } from "./AdminContentClient";

export const dynamic = "force-dynamic";

interface AnnouncementDoc {
  id: string;
  title: string;
  body: string;
  target_role: string;
  is_published: boolean;
  published_at?: string;
  created_at?: string;
}

export default async function AdminContentPage() {
  await requireRole(["admin"]);
  const db = getAdminDb();
  if (!db) return null;

  const [annData, cmsRow] = await Promise.all([
    listCollection<AnnouncementDoc>(db, COLLECTIONS.ANNOUNCEMENTS, {
      sortField: "created_at",
      sortDir: "desc",
    }),
    getDocById<{ id: string; value?: Record<string, unknown> }>(
      db,
      COLLECTIONS.SYSTEM_SETTINGS,
      "cms_homepage_content"
    ),
  ]);

  const defaultCms = {
    hero_badge: "Trusted Academic Mentorship Marketplace",
    hero_title: "Learn Better. Connect Smarter. Grow Together.",
    hero_subtitle:
      "Book verified 1-on-1 educators across STEM, languages, humanities, and test prep with real-time chat and live classrooms.",
    featured_notice: "Verified educators support Razorpay INR/UPI and Stripe checkout.",
    faq_items: [
      {
        q: "How are MENTORA educators verified?",
        a: "Administrators inspect academic credentials before granting Verified status.",
      },
      {
        q: "What is the cancellation and refund policy?",
        a: "100% refund 24h+ ahead, 50% refund between 2-24h, non-refundable under 2h.",
      },
    ],
  };

  const cmsValue =
    cmsRow?.value && typeof cmsRow.value === "object"
      ? { ...defaultCms, ...cmsRow.value }
      : defaultCms;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Content Management &amp; Announcements</h1>
        <p className="text-sm text-slate-500">
          Broadcast targeted platform announcements and manage public homepage copy &amp; FAQ items.
        </p>
      </div>
      <AdminContentClient
        initialAnnouncements={annData.map((a) => ({
          ...a,
          published_at: a.published_at || a.created_at || new Date().toISOString(),
        }))}
        initialCms={cmsValue}
      />
    </div>
  );
}
