"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CalendarCheck,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  CreditCard,
  DollarSign,
  FileText,
  GraduationCap,
  Heart,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Percent,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Star,
  Sun,
  TrendingUp,
  User,
  Users,
  Video,
  X,
} from "lucide-react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { getFirebaseAuth, syncFirebaseSessionCookie } from "@/lib/firebase/client";
import { useTheme } from "./ThemeProvider";
import type { NotificationItem, Profile, UserRole } from "@/types/database";

const ICON_MAP = {
  LayoutDashboard,
  Search,
  BookOpen,
  CalendarCheck,
  Video,
  MessageSquare,
  Calendar,
  TrendingUp,
  Heart,
  CreditCard,
  Star,
  Bell,
  User,
  Settings,
  HelpCircle,
  Clock,
  ClipboardList,
  Users,
  FileText,
  DollarSign,
  ShieldCheck,
  Award,
  Percent,
  AlertTriangle,
  BarChart3,
  Sliders,
  ScrollText,
  CheckCircle2,
  GraduationCap,
  Sparkles,
};

export type IconKey = keyof typeof ICON_MAP;

export interface NavItem {
  href: string;
  label: string;
  icon: IconKey;
}

const ROLE_NAVS: Record<UserRole, NavItem[]> = {
  student: [
    { href: "/student/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
    { href: "/student/find-teachers", label: "Find Teachers", icon: "Search" },
    { href: "/student/subjects", label: "Subjects", icon: "BookOpen" },
    { href: "/student/bookings", label: "My Bookings", icon: "CalendarCheck" },
    { href: "/student/classes", label: "My Classes", icon: "Video" },
    { href: "/student/messages", label: "Messages", icon: "MessageSquare" },
    { href: "/student/calendar", label: "Calendar", icon: "Calendar" },
    { href: "/student/progress", label: "Learning Progress", icon: "TrendingUp" },
    { href: "/student/ai", label: "MENTORA AI", icon: "Sparkles" },
    { href: "/student/favorites", label: "Favorites", icon: "Heart" },
    { href: "/student/payments", label: "Payments", icon: "CreditCard" },
    { href: "/student/reviews", label: "Reviews", icon: "Star" },
    { href: "/student/notifications", label: "Notifications", icon: "Bell" },
    { href: "/student/profile", label: "Profile", icon: "User" },
    { href: "/student/settings", label: "Settings", icon: "Settings" },
    { href: "/student/support", label: "Support", icon: "HelpCircle" },
  ],
  teacher: [
    { href: "/teacher/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
    { href: "/teacher/profile", label: "My Profile", icon: "User" },
    { href: "/teacher/subjects", label: "My Subjects", icon: "BookOpen" },
    { href: "/teacher/availability", label: "Availability", icon: "Clock" },
    { href: "/teacher/requests", label: "Booking Requests", icon: "CalendarCheck" },
    { href: "/teacher/schedule", label: "Schedule", icon: "Calendar" },
    { href: "/teacher/students", label: "My Students", icon: "Users" },
    { href: "/teacher/classes", label: "My Classes", icon: "Video" },
    { href: "/teacher/messages", label: "Messages", icon: "MessageSquare" },
    { href: "/teacher/materials", label: "Learning Materials", icon: "FileText" },
    { href: "/teacher/assignments", label: "Assignments", icon: "ClipboardList" },
    { href: "/teacher/earnings", label: "Earnings", icon: "DollarSign" },
    { href: "/teacher/reviews", label: "Reviews", icon: "Star" },
    { href: "/teacher/notifications", label: "Notifications", icon: "Bell" },
    { href: "/teacher/settings", label: "Settings", icon: "Settings" },
    { href: "/teacher/support", label: "Support", icon: "HelpCircle" },
  ],
  admin: [
    { href: "/admin/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
    { href: "/admin/users", label: "User Management", icon: "Users" },
    { href: "/admin/students", label: "Student Management", icon: "GraduationCap" },
    { href: "/admin/teachers", label: "Teacher Management", icon: "Award" },
    { href: "/admin/verification", label: "Teacher Verification", icon: "ShieldCheck" },
    { href: "/admin/subjects", label: "Subjects", icon: "BookOpen" },
    { href: "/admin/bookings", label: "Bookings", icon: "CalendarCheck" },
    { href: "/admin/classes", label: "Classes", icon: "Video" },
    { href: "/admin/payments", label: "Payments", icon: "CreditCard" },
    { href: "/admin/commissions", label: "Commissions", icon: "Percent" },
    { href: "/admin/reviews", label: "Reviews", icon: "Star" },
    { href: "/admin/complaints", label: "Complaints", icon: "AlertTriangle" },
    { href: "/admin/notifications", label: "Notifications", icon: "Bell" },
    { href: "/admin/reports", label: "Reports", icon: "BarChart3" },
    { href: "/admin/content", label: "Content Management", icon: "FileText" },
    { href: "/admin/settings", label: "Settings", icon: "Sliders" },
    { href: "/admin/audit-logs", label: "Audit Logs", icon: "ScrollText" },
  ],
};

export function PortalShell({
  profile,
  unreadNotifications = 0,
  children,
}: {
  profile: Profile;
  unreadNotifications?: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [recentNotifs, setRecentNotifs] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(unreadNotifications);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [liveToast, setLiveToast] = useState<NotificationItem | null>(null);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const previousNotifIds = useRef<Set<string> | null>(null);

  const navItems = ROLE_NAVS[profile.role] ?? ROLE_NAVS.student;

  useEffect(() => {
    const saved = window.localStorage.getItem("mentora-sidebar-collapsed");
    if (saved === "true") setCollapsed(true);
  }, []);

  useEffect(() => {
    setUnreadCount(unreadNotifications);
  }, [unreadNotifications]);

  const refreshNotificationsFromApi = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json() as { items?: NotificationItem[]; unreadCount?: number; unreadMessageCount?: number };
      const items = data.items || [];
      const priorIds = previousNotifIds.current;
      if (priorIds) {
        for (const item of items) {
          const ageMs = Date.now() - Date.parse(item.created_at || "");
          if (priorIds.has(item.id) || item.is_read || !Number.isFinite(ageMs) || ageMs >= 15_000) continue;
          setLiveToast(item);
          window.setTimeout(() => setLiveToast((current) => current?.id === item.id ? null : current), 5000);
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification(item.title, { body: item.body });
          }
        }
      }
      previousNotifIds.current = new Set(items.map((item) => item.id));
      setRecentNotifs(items.slice(0, 6));
      setUnreadCount(Number(data.unreadCount ?? items.filter((item) => !item.is_read).length));
      setUnreadChatCount(Number(data.unreadMessageCount ?? items.filter((item) => item.type === "message" && !item.is_read).length));
    } catch {
      // Keep the last known notification state when the API is temporarily unavailable.
    }
  }, []);

  // Notifications use the authenticated API so permission-denied Firestore
  // listeners cannot break the portal or create extra listeners on every route.
  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;

    let pollTimer: number | null = null;
    const clearPoll = () => {
      if (pollTimer !== null) window.clearInterval(pollTimer);
      pollTimer = null;
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshNotificationsFromApi();
    };
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      clearPoll();

      if (!user || user.uid !== profile.id) {
        setRecentNotifs([]);
        setUnreadCount(unreadNotifications);
        setUnreadChatCount(0);
        previousNotifIds.current = null;
        return;
      }

      void refreshNotificationsFromApi();
      pollTimer = window.setInterval(() => void refreshNotificationsFromApi(), 30_000);
    });
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      unsubscribeAuth();
      clearPoll();
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [profile.id, unreadNotifications, refreshNotificationsFromApi]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    window.localStorage.setItem("mentora-sidebar-collapsed", String(next));
  };

  const openNotifPanel = () => {
    setNotifOpen((prev) => {
      const next = !prev;
      if (next) void refreshNotificationsFromApi();
      return next;
    });
    setProfileOpen(false);
  };

  const markAllNotifsRead = async () => {
    const response = await fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_all_read" }),
    }).catch(() => null);
    if (!response?.ok) return;
    setRecentNotifs((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
  };

  const handleSignOut = async () => {
    const auth = getFirebaseAuth();
    // Firebase sign-out is local. Clear the server cookie at the same time so the
    // next route does not wait for two sequential auth operations.
    const tasks: Promise<unknown>[] = [syncFirebaseSessionCookie(null)];
    if (auth) tasks.push(signOut(auth));
    await Promise.all(tasks);
    router.replace("/login");
  };

  const renderIcon = (key: IconKey | "GraduationCap") => {
    if (key === "GraduationCap") return <GraduationCap className="h-4 w-4 shrink-0" />;
    const IconComp = ICON_MAP[key as IconKey] ?? LayoutDashboard;
    return <IconComp className="h-4 w-4 shrink-0" />;
  };

  const renderSidebarContent = (isCompact: boolean) => (
    <div className="flex h-full flex-col justify-between bg-white px-3 py-5 dark:bg-slate-950">
      <div className="space-y-5 overflow-y-auto pr-1">
        <div className={`flex items-center ${isCompact ? "justify-center" : "justify-between px-2"}`}>
          <Link href="/" className="flex items-center gap-2.5" title="MENTORA Home">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-900 via-blue-600 to-purple-600 text-white shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </div>
            {!isCompact && (
              <div>
                <div className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                  MENTORA
                </div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-cyan-400">
                  {profile.role} Portal
                </div>
              </div>
            )}
          </Link>

          {!isCompact && (
            <button
              type="button"
              onClick={toggleCollapsed}
              className="hidden rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 lg:flex dark:hover:bg-slate-800 dark:hover:text-slate-200"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {isCompact && (
          <button
            type="button"
            onClick={toggleCollapsed}
            className="mx-auto hidden h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 lg:flex dark:hover:bg-slate-800 dark:hover:text-slate-200"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        <nav className="space-y-0.5">
          {navItems.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onMouseEnter={() => router.prefetch(item.href)}
                onFocus={() => router.prefetch(item.href)}
                title={isCompact ? item.label : undefined}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center ${isCompact ? "justify-center px-2" : "justify-between px-3"} rounded-xl py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-gradient-to-r from-blue-700 to-indigo-700 text-white shadow-sm"
                    : "text-slate-600 hover:bg-blue-50/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {renderIcon(item.icon)}
                  {!isCompact && <span>{item.label}</span>}
                </span>
                {!isCompact && item.label === "Notifications" && unreadCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? "bg-white text-blue-700" : "bg-blue-600 text-white"
                    }`}
                  >
                    {unreadCount}
                  </span>
                )}
                {!isCompact && item.label === "Messages" && unreadChatCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? "bg-white text-blue-700" : "bg-purple-600 text-white"
                    }`}
                  >
                    {unreadChatCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
        {!isCompact && (
          <div className="mb-3 rounded-xl bg-blue-50/70 p-3 dark:bg-slate-900">
            <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">
              {profile.full_name || profile.email}
            </div>
            <div className="truncate text-xs text-slate-500 dark:text-slate-400">{profile.email}</div>
          </div>
        )}
        <button
          type="button"
          onClick={handleSignOut}
          title={isCompact ? "Sign Out" : undefined}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/50"
        >
          <LogOut className="h-4 w-4" />
          {!isCompact && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  const activeTitle =
    navItems.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))?.label ?? "Workspace";

  return (
    <div className="min-h-screen bg-[#F0F7FF] text-slate-900 dark:bg-[#070B14] dark:text-slate-100">
      {/* Collapsible Desktop Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden border-r border-blue-100 transition-all duration-200 lg:block dark:border-slate-800 ${
          collapsed ? "w-20" : "w-64"
        }`}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={() => setSidebarOpen(false)} />
          <div className="relative z-10 w-72 border-r border-blue-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1 text-slate-500"
              aria-label="Close sidebar"
            >
              <X className="h-5 w-5" />
            </button>
            {renderSidebarContent(false)}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className={`transition-all duration-200 ${collapsed ? "lg:pl-20" : "lg:pl-64"}`}>
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-blue-100 bg-white/90 px-4 backdrop-blur-md sm:px-6 dark:border-slate-800 dark:bg-slate-950/90">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-slate-200 p-2 text-slate-700 lg:hidden dark:border-slate-800 dark:text-slate-200"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              <span className="hidden rounded-lg bg-blue-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-blue-700 sm:inline-block dark:bg-blue-950 dark:text-cyan-300">
                {profile.role}
              </span>
              <span className="text-sm font-bold text-slate-800 dark:text-slate-100">{activeTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
            >
              {theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notification Panel Dropdown */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={openNotifPanel}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                aria-label="Open notification panel"
                aria-expanded={notifOpen}
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Notifications
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotifsRead}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline dark:text-cyan-400"
                      >
                        <CheckCheck className="h-3.5 w-3.5" /> Mark read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                    {recentNotifs.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        You are all caught up!
                      </div>
                    ) : (
                      recentNotifs.map((n) => (
                        <Link
                          key={n.id}
                          href={n.action_url || `/${profile.role}/notifications`}
                          onClick={() => setNotifOpen(false)}
                          className={`block px-4 py-3 transition hover:bg-blue-50/50 dark:hover:bg-slate-800/50 ${
                            n.is_read ? "opacity-75" : "bg-blue-50/40 dark:bg-blue-950/20"
                          }`}
                        >
                          <div className="text-xs font-bold text-slate-900 dark:text-white">{n.title}</div>
                          <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                            {n.body}
                          </div>
                        </Link>
                      ))
                    )}
                  </div>
                  <Link
                    href={`/${profile.role}/notifications`}
                    onClick={() => setNotifOpen(false)}
                    className="block border-t border-slate-100 bg-[#F0F7FF]/60 px-4 py-2.5 text-center text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-slate-800 dark:bg-slate-950 dark:text-cyan-400"
                  >
                    View All Notifications →
                  </Link>
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(!profileOpen);
                  setNotifOpen(false);
                }}
                aria-expanded={profileOpen}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pl-1.5 pr-2.5 text-left transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-700 to-purple-600 text-xs font-bold text-white">
                  {(profile.full_name || profile.email).charAt(0).toUpperCase()}
                </div>
                <div className="hidden sm:block">
                  <div className="max-w-[110px] truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                    {profile.full_name || "Account"}
                  </div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
                  <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                    <div className="truncate text-sm font-bold">{profile.full_name || "MENTORA User"}</div>
                    <div className="truncate text-xs text-slate-500">{profile.email}</div>
                    <span className="mt-1.5 inline-block rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-700 dark:bg-blue-950 dark:text-cyan-300">
                      {profile.role}
                    </span>
                  </div>
                  <div className="p-1.5 text-xs font-medium">
                    <Link
                      href={profile.role === "admin" ? "/admin/settings" : `/${profile.role}/profile`}
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <User className="h-4 w-4 text-blue-600" /> My Profile
                    </Link>
                    <Link
                      href={`/${profile.role}/settings`}
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Settings className="h-4 w-4 text-purple-600" /> Settings
                    </Link>
                    {profile.role !== "admin" && (
                      <Link
                        href={`/${profile.role}/support`}
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-slate-700 hover:bg-blue-50 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <HelpCircle className="h-4 w-4 text-cyan-600" /> Help & Support
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"
                    >
                      <LogOut className="h-4 w-4" /> Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">{children}</main>
        {liveToast && (
          <div className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl border border-blue-200 bg-white p-4 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-2">
              <Link
                href={liveToast.action_url || `/${profile.role}/notifications`}
                onClick={() => setLiveToast(null)}
                className="space-y-1"
              >
                <div className="text-xs font-extrabold text-blue-700 dark:text-cyan-400">{liveToast.title}</div>
                <div className="text-xs text-slate-600 dark:text-slate-300">{liveToast.body}</div>
              </Link>
              <button type="button" onClick={() => setLiveToast(null)} className="text-slate-400 hover:text-slate-600">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
