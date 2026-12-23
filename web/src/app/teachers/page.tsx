import React from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { TeacherExploreClient } from "@/components/TeacherExploreClient";
import { getSessionProfile } from "@/lib/auth/guards";
import { fetchDiscoveryCatalog } from "@/lib/booking/catalogServer";
import { getAdminDb } from "@/lib/firebase/admin";

export const dynamic = "force-dynamic";

export default async function ExploreTeachersPage({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string; q?: string }>;
}) {
  const params = await searchParams;
  const { userId, profile } = await getSessionProfile();
  const db = getAdminDb();

  const catalog = db
    ? await fetchDiscoveryCatalog(db, userId)
    : { teachers: [], subjects: [], busySlotsByTeacher: {}, favoriteIds: [] };

  return (
    <div className="min-h-screen bg-[#F0F7FF] dark:bg-[#070B14]">
      <Navbar userRole={profile?.role} userName={profile?.full_name} />
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-8">
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">Explore Verified Teachers</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Search verified educators by subject, qualification, price range, teaching mode, rating, and live available dates.
          </p>
        </div>
        <TeacherExploreClient
          teachers={catalog.teachers}
          subjects={catalog.subjects}
          busySlotsByTeacher={catalog.busySlotsByTeacher}
          initialFavoriteIds={catalog.favoriteIds}
          viewerId={userId}
          viewerRole={profile?.role ?? null}
          initialSubjectSlug={params.subject ?? ""}
          initialQuery={params.q ?? ""}
        />
      </main>
      <Footer />
    </div>
  );
}
