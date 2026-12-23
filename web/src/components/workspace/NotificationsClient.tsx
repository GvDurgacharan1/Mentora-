"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bell, BellRing, CheckCheck } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import type { NotificationItem } from "@/types/database";

const CATEGORY_FILTERS = [
  ["all", "All"],
  ["unread", "Unread"],
  ["booking", "Bookings"],
  ["message", "Messages"],
  ["class", "Classes"],
  ["payment", "Payments"],
  ["assignment", "Assignments"],
  ["verification", "Verification"],
] as const;

export function NotificationsClient({
  initialNotifications,
}: {
  initialNotifications: NotificationItem[];
}) {
  const [items, setItems] = useState<NotificationItem[]>(initialNotifications);
  const [filter, setFilter] = useState<string>("all");
  const [pushPerm, setPushPerm] = useState<string>("default");
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setPushPerm(Notification.permission);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const refreshFromApi = async () => {
      const response = await fetch("/api/notifications", { cache: "no-store" }).catch(() => null);
      if (!response?.ok) return;
      const data = await response.json().catch(() => null) as { items?: NotificationItem[] } | null;
      if (active && data?.items) setItems(data.items);
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshFromApi();
    };
    void refreshFromApi();
    const timer = window.setInterval(() => void refreshFromApi(), 30_000);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  const enableBrowserPush = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    setPushPerm(perm);
  };

  const markOne = async (id: string) => {
    setActionError(null);
    try {
      const response = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_read", id }),
      });
      if (!response.ok) throw new Error("Could not mark this notification as read.");
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not update notifications.");
    }
  };

  const markAllRead = async () => {
    setActionError(null);
    try {
      const response = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_all_read" }),
      });
      if (!response.ok) throw new Error("Could not mark notifications as read.");
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not update notifications.");
    }
  };

  const filtered = useMemo(() => {
    return items.filter((n) => {
      if (filter === "unread") return !n.is_read;
      if (filter !== "all") return n.type === filter;
      return true;
    });
  }, [filter, items]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Notifications</h1>
          <p className="text-sm text-slate-500">
            Real-time updates for bookings, messages, live classes, assignments, payments, and verifications.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {pushPerm !== "granted" && (
            <button
              type="button"
              onClick={enableBrowserPush}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800"
            >
              <BellRing className="h-4 w-4" /> Enable Desktop Alerts
            </button>
          )}
          {items.some((n) => !n.is_read) && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-cyan-300"
            >
              <CheckCheck className="h-4 w-4" /> Mark All Read
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {CATEGORY_FILTERS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              filter === key
                ? "bg-blue-700 text-white"
                : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {actionError && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
          {actionError}
        </p>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No matching notifications"
          description="Live session alerts, chat notifications, payment updates, and assignment alerts appear here."
        />
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => (
            <div
              key={item.id}
              onClick={() => !item.is_read && markOne(item.id)}
              className={`cursor-pointer rounded-2xl border p-4 transition ${
                item.is_read
                  ? "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                  : "border-blue-300 bg-blue-50/70 dark:border-blue-800 dark:bg-blue-950/30"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold">{item.title}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {item.type}
                    </span>
                    {!item.is_read && (
                      <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        New
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{item.body}</p>
                </div>
                <span className="shrink-0 text-[11px] text-slate-400">
                  {new Date(item.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
              {item.action_url && (
                <Link
                  href={item.action_url}
                  className="mt-2 inline-block text-xs font-semibold text-blue-700 hover:underline dark:text-cyan-400"
                >
                  Open →
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
