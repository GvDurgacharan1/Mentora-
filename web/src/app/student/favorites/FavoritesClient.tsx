"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Heart, Star, Trash2 } from "lucide-react";
import { deleteDoc, doc } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { EmptyState } from "@/components/EmptyState";

export interface FavoriteTeacherItem {
  id: string;
  teacher_id: string;
  teacher?: {
    id: string;
    full_name: string;
    email: string;
  };
  teacher_profile?: {
    headline: string;
    hourly_rate: number;
    rating_avg: number;
  };
}

export function FavoritesClient({ initialItems }: { initialItems: FavoriteTeacherItem[] }) {
  const [items, setItems] = useState(initialItems);

  const removeFav = async (id: string) => {
    const db = getFirebaseDb();
    if (!db) return;
    await deleteDoc(doc(db, COLLECTIONS.FAVORITES, id));
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  if (items.length === 0) {
    return (
      <EmptyState
        icon={Heart}
        title="No saved teachers yet"
        description="Save educators from Explore Teachers to revisit their availability quickly."
        action={
          <Link href="/student/find-teachers" className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white">
            Explore Teachers
          </Link>
        }
      />
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((fav) => (
        <div key={fav.id} className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-base font-bold">{fav.teacher?.full_name || "Educator"}</h2>
              <p className="text-xs text-slate-500">{fav.teacher_profile?.headline}</p>
            </div>
            <button
              type="button"
              onClick={() => removeFav(fav.id)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
              aria-label="Remove favorite"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1 font-semibold text-amber-600">
              <Star className="h-3.5 w-3.5 fill-current" />
              {Number(fav.teacher_profile?.rating_avg ?? 0).toFixed(1)}
            </span>
            <Link href={`/teachers/${fav.teacher_id}`} className="font-bold text-blue-700 hover:underline dark:text-cyan-400">
              Book Session →
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
