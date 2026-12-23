import type { Firestore } from "firebase-admin/firestore";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { hydrateTeachers, listCollection } from "@/lib/firebase/serverStore";
import type { Booking, Subject, TeacherProfile } from "@/types/database";
import type { BusySlot } from "./slots";

type PublicDiscoveryCatalog = {
  teachers: Awaited<ReturnType<typeof hydrateTeachers>>;
  subjects: Subject[];
  busySlotsByTeacher: Record<string, BusySlot[]>;
};

const PUBLIC_CATALOG_CACHE_MS = 30_000;
const publicCatalogCache = new WeakMap<Firestore, {
  expiresAt: number;
  value: Promise<PublicDiscoveryCatalog>;
}>();

export function invalidatePublicDiscoveryCatalog(db: Firestore) {
  publicCatalogCache.delete(db);
}

async function getPublicDiscoveryCatalog(db: Firestore): Promise<PublicDiscoveryCatalog> {
  const now = Date.now();
  const cached = publicCatalogCache.get(db);
  if (cached && cached.expiresAt > now) return cached.value;

  const entry = {
    expiresAt: now + PUBLIC_CATALOG_CACHE_MS,
    value: loadPublicDiscoveryCatalog(db),
  };
  publicCatalogCache.set(db, entry);
  try {
    return await entry.value;
  } catch (error) {
    if (publicCatalogCache.get(db) === entry) publicCatalogCache.delete(db);
    throw error;
  }
}

async function loadPublicDiscoveryCatalog(db: Firestore): Promise<PublicDiscoveryCatalog> {
  const nowIso = new Date().toISOString();
  const [approvedTeachers, activeSubjects, activeBookings] = await Promise.all([
    listCollection<TeacherProfile>(db, COLLECTIONS.TEACHER_PROFILES, {
      filters: [{ field: "verification_status", op: "==", value: "approved" }],
      sortField: "rating_avg",
      sortDir: "desc",
    }),
    listCollection<Subject>(db, COLLECTIONS.SUBJECTS, {
      filters: [{ field: "is_active", op: "==", value: true }],
    }),
    listCollection<Booking>(db, COLLECTIONS.BOOKINGS, {
      filters: [{ field: "end_at", op: ">=", value: nowIso }],
      sortField: "end_at",
      sortDir: "asc",
      limit: 1000,
      useServerOrder: true,
    }),
  ]);
  activeSubjects.sort((a, b) => Number(a.display_order) - Number(b.display_order));

  const teachers = await hydrateTeachers(db, approvedTeachers, {
    includeAllAvailability: false,
    approvedQualificationsOnly: true,
    subjects: activeSubjects,
  });

  const busySlotsByTeacher: Record<string, BusySlot[]> = {};
  for (const b of activeBookings) {
    if (!["pending", "confirmed", "rescheduled"].includes(b.status)) continue;
    if (!busySlotsByTeacher[b.teacher_id]) busySlotsByTeacher[b.teacher_id] = [];
    busySlotsByTeacher[b.teacher_id].push({
      start_at: b.start_at,
      end_at: b.end_at,
      status: b.status as BusySlot["status"],
      id: b.id,
      subject_id: b.subject_id,
      group_session_id: b.group_session_id,
      group_capacity: b.group_capacity,
    });
  }

  return {
    teachers,
    subjects: activeSubjects,
    busySlotsByTeacher,
  };
}

export async function fetchDiscoveryCatalog(db: Firestore, viewerId: string | null) {
  const [catalog, favDocs] = await Promise.all([
    getPublicDiscoveryCatalog(db),
    viewerId
      ? listCollection<{ id: string; student_id: string; teacher_id: string }>(db, COLLECTIONS.FAVORITES, {
          filters: [{ field: "student_id", op: "==", value: viewerId }],
        })
      : Promise.resolve([]),
  ]);

  return {
    ...catalog,
    favoriteIds: favDocs.map((favorite) => favorite.teacher_id),
  };
}
