import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  Linking,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Stack, router, useLocalSearchParams, usePathname } from "expo-router";
import {
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CalendarCheck,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  Clock3,
  CreditCard,
  DollarSign,
  FileText,
  GraduationCap,
  Heart,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Percent,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  UserRound,
  Users,
  Video,
  X,
  type LucideIcon,
} from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { callMentoraApi, webApiBaseUrl } from "@/lib/firebase";

type Role = "student" | "teacher" | "admin";

interface MenuItem {
  label: string;
  icon: LucideIcon;
  path: string;
  nativePath?: string;
}

interface NotificationRow {
  id: string;
  title?: string;
  body?: string;
  is_read?: boolean;
  action_url?: string;
  created_at?: string;
}

const roleMenus: Record<Role, MenuItem[]> = {
  student: [
    { label: "Dashboard", icon: LayoutDashboard, path: "/student/dashboard", nativePath: "/(student)" },
    { label: "Find Teachers", icon: Search, path: "/student/find-teachers", nativePath: "/(student)/explore" },
    { label: "Subjects", icon: BookOpen, path: "/student/subjects", nativePath: "/(student)/explore" },
    { label: "My Bookings", icon: CalendarCheck, path: "/student/bookings", nativePath: "/(student)/schedule?tab=bookings" },
    { label: "My Classes", icon: Video, path: "/student/classes", nativePath: "/(student)/schedule?tab=classes" },
    { label: "Messages", icon: MessageSquare, path: "/student/messages", nativePath: "/(student)/messages" },
    { label: "Calendar", icon: Calendar, path: "/student/calendar", nativePath: "/(student)/schedule?tab=calendar" },
    { label: "Learning Progress", icon: BarChart3, path: "/student/progress", nativePath: "/(student)/progress" },
    { label: "MENTORA AI", icon: Sparkles, path: "/student/ai", nativePath: "/(student)/ai" },
    { label: "Favorites", icon: Heart, path: "/student/favorites", nativePath: "/(student)/favorites" },
    { label: "Payments", icon: CreditCard, path: "/student/payments", nativePath: "/(student)/profile?section=payments" },
    { label: "Reviews", icon: Star, path: "/student/reviews", nativePath: "/(student)/profile" },
    { label: "Notifications", icon: Bell, path: "/student/notifications", nativePath: "/(student)/notifications" },
    { label: "Settings", icon: Settings, path: "/student/settings", nativePath: "/(student)/profile?section=settings" },
    { label: "Support", icon: HelpCircle, path: "/student/support", nativePath: "/(student)/profile?section=support" },
  ],
  teacher: [
    { label: "Dashboard", icon: LayoutDashboard, path: "/teacher/dashboard", nativePath: "/(teacher)" },
    { label: "My Subjects", icon: BookOpen, path: "/teacher/subjects", nativePath: "/(teacher)/setup" },
    { label: "Availability", icon: Clock3, path: "/teacher/availability", nativePath: "/(teacher)/setup" },
    { label: "Booking Requests", icon: CalendarCheck, path: "/teacher/requests", nativePath: "/(teacher)" },
    { label: "Schedule", icon: Calendar, path: "/teacher/schedule", nativePath: "/(teacher)/classes" },
    { label: "My Students", icon: Users, path: "/teacher/students" },
    { label: "My Classes", icon: Video, path: "/teacher/classes", nativePath: "/(teacher)/classes" },
    { label: "Messages", icon: MessageSquare, path: "/teacher/messages", nativePath: "/(teacher)/messages" },
    { label: "AI Teaching Assistant", icon: Sparkles, path: "/teacher/ai", nativePath: "/(teacher)/ai" },
    { label: "Learning Materials", icon: FileText, path: "/teacher/materials" },
    { label: "Assignments", icon: ClipboardList, path: "/teacher/assignments" },
    { label: "Earnings", icon: DollarSign, path: "/teacher/earnings", nativePath: "/(teacher)/earnings" },
    { label: "Reviews", icon: Star, path: "/teacher/reviews", nativePath: "/(teacher)/reviews" },
    { label: "Notifications", icon: Bell, path: "/teacher/notifications", nativePath: "/(teacher)/notifications" },
    { label: "Settings", icon: Settings, path: "/teacher/settings", nativePath: "/(teacher)/profile" },
    { label: "Support", icon: HelpCircle, path: "/teacher/support", nativePath: "/(teacher)/profile" },
  ],
  admin: [
    { label: "Dashboard", icon: LayoutDashboard, path: "/admin/dashboard", nativePath: "/(admin)" },
    { label: "User Management", icon: Users, path: "/admin/users", nativePath: "/(admin)/users" },
    { label: "Student Management", icon: GraduationCap, path: "/admin/students", nativePath: "/(admin)/students" },
    { label: "Teacher Management", icon: Award, path: "/admin/teachers", nativePath: "/(admin)/teachers" },
    { label: "Teacher Verification", icon: ShieldCheck, path: "/admin/verification", nativePath: "/(admin)/verification" },
    { label: "Subjects", icon: BookOpen, path: "/admin/subjects", nativePath: "/(admin)/subjects" },
    { label: "Bookings", icon: CalendarCheck, path: "/admin/bookings", nativePath: "/(admin)/bookings" },
    { label: "Classes", icon: Video, path: "/admin/classes", nativePath: "/(admin)/classes" },
    { label: "Payments", icon: CreditCard, path: "/admin/payments", nativePath: "/(admin)/payments" },
    { label: "Commissions", icon: Percent, path: "/admin/commissions", nativePath: "/(admin)/commissions" },
    { label: "Reviews", icon: Star, path: "/admin/reviews", nativePath: "/(admin)/reviews" },
    { label: "Complaints", icon: AlertTriangle, path: "/admin/complaints", nativePath: "/(admin)/complaints" },
    { label: "Notifications", icon: Bell, path: "/admin/notifications", nativePath: "/(admin)/notifications" },
    { label: "Reports", icon: BarChart3, path: "/admin/reports", nativePath: "/(admin)/reports" },
    { label: "Content Management", icon: FileText, path: "/admin/content", nativePath: "/(admin)/content" },
    { label: "Settings", icon: SlidersHorizontal, path: "/admin/settings", nativePath: "/(admin)/system" },
    { label: "Audit Logs", icon: ScrollText, path: "/admin/audit-logs", nativePath: "/(admin)/audit-logs" },
  ],
};

function dateLabel(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

function normalizeNativePath(path: string) {
  return path.replace(/^\/\([^)]+\)/, "") || "/";
}

function menuItemMatchesRoute(item: MenuItem, pathname: string, section?: string, tab?: string) {
  if (!item.nativePath) return false;
  const targetPath = item.nativePath.split("?")[0] || item.nativePath;
  const currentPath = normalizeNativePath(pathname);
  const normalizedTarget = normalizeNativePath(targetPath);
  const pathMatches = pathname === targetPath || pathname.startsWith(targetPath + "/") ||
    currentPath === normalizedTarget || currentPath.startsWith(normalizedTarget + "/");
  const targetSection = item.nativePath.match(/[?&]section=([^&]+)/)?.[1];
  const targetTab = item.nativePath.match(/[?&]tab=([^&]+)/)?.[1];
  if (item.label === "Profile" && normalizedTarget.endsWith("/profile") && (section || tab)) return false;
  return pathMatches && (!targetSection || section === targetSection) && (!targetTab || tab === targetTab);
}

export function PortalShell({ role }: { role: Role }) {
  const { profile, user, signOut } = useAuth();
  const { colors } = useMentoraTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const pathname = usePathname();
  const routeParams = useLocalSearchParams<{ section?: string; tab?: string }>();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [assistantPosition, setAssistantPosition] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!profile?.id) {
      // This branch clears user-scoped data when the external auth profile disappears.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNotifications([]);
      return;
    }
    let active = true;
    const refresh = async () => {
      const response = await callMentoraApi<{ items?: NotificationRow[] }>("/api/notifications", {}, user).catch(() => null);
      if (active && response?.ok) setNotifications(response.data.items || []);
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [profile?.id, user]);

  const unreadCount = useMemo(() => notifications.filter((item) => !item.is_read).length, [notifications]);
  const recentNotifications = notifications.slice(0, 6);
  const profilePath = role === "admin" ? "/(admin)/profile" : role === "teacher" ? "/(teacher)/profile" : "/(student)/profile";
  const notificationsPath = role === "admin" ? "/(admin)/notifications" : role === "teacher" ? "/(teacher)/notifications" : "/(student)/notifications";

  const navigateTo = (item: MenuItem) => {
    setMenuOpen(false);
    if (item.nativePath) {
      router.replace(item.nativePath as never);
      return;
    }
    Linking.openURL(`${webApiBaseUrl}${item.path}`).catch(() => {
      Alert.alert("Could not open page", "The web portal could not be opened. Check your connection and try again.");
    });
  };

  const markRead = async (item: NotificationRow) => {
    if (item.is_read || !item.id) return;
    try {
      const response = await callMentoraApi<{ error?: string }>("/api/notifications", {
        method: "POST",
        body: JSON.stringify({ action: "mark_read", id: item.id }),
      }, user);
      if (!response.ok) throw new Error(response.data.error || "Please try again.");
      setNotifications((current) => current.map((row) => row.id === item.id ? { ...row, is_read: true } : row));
    } catch {
      Alert.alert("Could not update notification", "Please check your connection and try again.");
    }
  };

  const markAllRead = async () => {
    try {
      const response = await callMentoraApi<{ error?: string }>("/api/notifications", {
        method: "POST",
        body: JSON.stringify({ action: "mark_all_read" }),
      }, user);
      if (!response.ok) throw new Error(response.data.error || "Please try again.");
      setNotifications((current) => current.map((item) => ({ ...item, is_read: true })));
    } catch {
      Alert.alert("Could not update notifications", "Please check your connection and try again.");
    }
  };

  const openNotification = (item: NotificationRow) => {
    void markRead(item);
    setNotificationsOpen(false);
    let actionPath = item.action_url;
    if (actionPath && !actionPath.startsWith("/")) {
      try {
        actionPath = new URL(actionPath).pathname;
      } catch {
        actionPath = undefined;
      }
    }
    const destination = roleMenus[role].find((menuItem) => menuItem.path === actionPath);
    if (destination) navigateTo(destination);
    else router.push(notificationsPath as never);
  };

  const initials = (profile?.full_name || profile?.email || "M").trim().charAt(0).toUpperCase();
  const activeMenuItem = roleMenus[role].find((item) =>
    menuItemMatchesRoute(item, pathname, routeParams.section, routeParams.tab)
  );
  const pageName = activeMenuItem?.label || pathname.split("/").filter(Boolean).pop()?.replace(/-/g, " ") || "Dashboard";

  const assistantPanResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) + Math.abs(gesture.dy) > 7,
    onPanResponderMove: (_event, gesture) => {
      const maxX = Math.max(8, width - 64);
      const maxY = Math.max(insets.top + 64, height - insets.bottom - 64);
      setAssistantPosition({
        x: Math.max(8, Math.min(maxX, gesture.moveX - 29)),
        y: Math.max(insets.top + 64, Math.min(maxY, gesture.moveY - 29)),
      });
    },
    onPanResponderRelease: () => undefined,
  }), [height, insets.bottom, insets.top, width]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border, paddingTop: insets.top + 7 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open navigation menu"
          onPress={() => setMenuOpen(true)}
          style={styles.brandButton}
        >
          <View style={[styles.logoBox, { backgroundColor: colors.primary }]}>
            <GraduationCap color="#FFFFFF" size={21} />
          </View>
          <View style={styles.brandTextWrap}>
            <Text style={[styles.brandTitle, { color: colors.text }]}>MENTORA</Text>
            <Text style={[styles.brandCaption, { color: colors.textMuted }]} numberOfLines={1}>{pageName}</Text>
          </View>
        </Pressable>

        <View style={styles.headerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={unreadCount ? `${unreadCount} unread notifications` : "Notifications"}
            onPress={() => setNotificationsOpen(true)}
            style={({ pressed }) => [styles.iconButton, { backgroundColor: pressed ? colors.surfaceVariant : "transparent" }]}
          >
            <Bell size={21} color={colors.text} />
            {unreadCount > 0 && (
              <View style={[styles.badge, { backgroundColor: colors.error }]}>
                <Text style={styles.badgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
              </View>
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open profile menu"
            onPress={() => setProfileOpen(true)}
            style={[styles.avatar, { backgroundColor: colors.primary, overflow: "hidden" }]}
          >
            {profile?.avatar_url ? <Image source={{ uri: profile.avatar_url }} style={{ width: "100%", height: "100%" }} /> : <Text style={styles.avatarText}>{initials}</Text>}
          </Pressable>
        </View>
      </View>

      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />

      {role !== "admin" && (
        <Pressable
          {...assistantPanResponder.panHandlers}
          accessibilityRole="button"
          accessibilityLabel="Open draggable MENTORA AI assistant"
          onPress={() => router.push((role === "student" ? "/(student)/ai" : "/(teacher)/ai") as never)}
          style={[
            styles.floatingAiButton,
            { backgroundColor: colors.primary, borderColor: colors.surface, shadowColor: colors.primary },
            assistantPosition
              ? { left: assistantPosition.x, top: assistantPosition.y, right: undefined, bottom: undefined }
              : { right: 18, bottom: insets.bottom + 86 },
          ]}
        >
          <Sparkles size={23} color="#FFFFFF" />
        </Pressable>
      )}

      <Modal visible={menuOpen} animationType="fade" transparent onRequestClose={() => setMenuOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} accessibilityLabel="Close navigation menu" />
          <View style={[styles.drawer, { width: Math.min(350, width - 44), backgroundColor: colors.surface, paddingTop: insets.top + 10, paddingBottom: insets.bottom + 12 }]}>
            <View style={[styles.drawerHeading, { borderBottomColor: colors.border }]}>
              <View>
                <Text style={[styles.drawerTitle, { color: colors.text }]}>MENTORA</Text>
                <Text style={[styles.drawerSubtitle, { color: colors.textMuted }]}>{profile?.full_name || profile?.email || "Your learning portal"}</Text>
              </View>
              <Pressable onPress={() => setMenuOpen(false)} accessibilityLabel="Close menu" style={styles.closeButton}>
                <X size={20} color={colors.textMuted} />
              </Pressable>
            </View>
            <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>{role.toUpperCase()} MENU</Text>
            <ScrollView contentContainerStyle={styles.menuList} showsVerticalScrollIndicator={false}>
              {roleMenus[role].map((item) => {
                const Icon = item.icon;
                const isActive = menuItemMatchesRoute(item, pathname, routeParams.section, routeParams.tab);
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={item.label}
                    onPress={() => navigateTo(item)}
                    style={({ pressed }) => [
                      styles.menuItem,
                      { backgroundColor: isActive ? `${colors.secondary}14` : pressed ? colors.surfaceVariant : "transparent" },
                    ]}
                  >
                    <Icon size={19} color={isActive ? colors.secondary : colors.textMuted} />
                    <Text style={[styles.menuItemText, { color: isActive ? colors.secondary : colors.text }]}>{item.label}</Text>
                    {!item.nativePath && <Text style={[styles.webTag, { color: colors.textMuted, borderColor: colors.border }]}>WEB</Text>}
                    {unreadCount > 0 && item.label === "Notifications" && <Text style={[styles.menuCount, { color: colors.error }]}>{unreadCount}</Text>}
                    {item.nativePath && !isActive && <ChevronRight size={16} color={colors.textMuted} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={notificationsOpen} animationType="fade" transparent onRequestClose={() => setNotificationsOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setNotificationsOpen(false)} accessibilityLabel="Close notifications" />
          <View style={[styles.popup, { width: Math.min(width - 24, 460), marginTop: insets.top + 50, backgroundColor: colors.surface, borderColor: colors.border, maxHeight: "75%" }]}>
            <View style={[styles.popupHeading, { borderBottomColor: colors.border }]}>
              <View style={styles.popupTitleGroup}>
                <Bell size={18} color={colors.secondary} />
                <Text style={[styles.popupTitle, { color: colors.text }]}>Notifications</Text>
              </View>
              <View style={styles.popupTitleGroup}>
                {unreadCount > 0 && (
                  <Pressable accessibilityRole="button" onPress={markAllRead} style={styles.markReadButton}>
                    <CheckCheck size={15} color={colors.secondary} />
                    <Text style={{ color: colors.secondary, fontSize: 12, fontWeight: "700" }}>Mark read</Text>
                  </Pressable>
                )}
                <Pressable onPress={() => setNotificationsOpen(false)} accessibilityLabel="Close notifications">
                  <X size={20} color={colors.textMuted} />
                </Pressable>
              </View>
            </View>
            <ScrollView>
              {recentNotifications.length === 0 ? (
                <Text style={[styles.emptyNotifications, { color: colors.textMuted }]}>You are all caught up!</Text>
              ) : recentNotifications.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => openNotification(item)}
                  style={[styles.notificationItem, { borderBottomColor: colors.border, backgroundColor: item.is_read ? "transparent" : `${colors.secondary}0D` }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.notificationTitle, { color: colors.text }]}>{item.title || "MENTORA Update"}</Text>
                    <Text style={[styles.notificationBody, { color: colors.textMuted }]} numberOfLines={2}>{item.body || ""}</Text>
                    <Text style={[styles.notificationDate, { color: colors.textMuted }]}>{dateLabel(item.created_at)}</Text>
                  </View>
                  {!item.is_read && <View style={[styles.unreadDot, { backgroundColor: colors.secondary }]} />}
                </Pressable>
              ))}
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              onPress={() => { setNotificationsOpen(false); router.push(notificationsPath as never); }}
              style={[styles.viewAllButton, { borderTopColor: colors.border }]}
            >
              <Text style={[styles.viewAllText, { color: colors.secondary }]}>View all notifications</Text>
              <ChevronRight size={16} color={colors.secondary} />
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={profileOpen} animationType="fade" transparent onRequestClose={() => setProfileOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setProfileOpen(false)} accessibilityLabel="Close profile menu" />
          <View style={[styles.profilePopup, { width: Math.min(width - 24, 430), backgroundColor: colors.surface, borderColor: colors.border, marginTop: insets.top + 50 }]}>
            <View style={styles.profilePopupHeader}>
              <View style={[styles.avatar, { backgroundColor: colors.primary, overflow: "hidden" }]}>
                {profile?.avatar_url ? <Image source={{ uri: profile.avatar_url }} style={{ width: "100%", height: "100%" }} /> : <Text style={styles.avatarText}>{initials}</Text>}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.profileName, { color: colors.text }]} numberOfLines={1}>{profile?.full_name || "MENTORA User"}</Text>
                <Text style={[styles.profileEmail, { color: colors.textMuted }]} numberOfLines={1}>{profile?.email}</Text>
                <Text style={[styles.rolePill, { color: colors.secondary, backgroundColor: `${colors.secondary}18` }]}>{role.toUpperCase()}</Text>
              </View>
              <Pressable onPress={() => setProfileOpen(false)} accessibilityLabel="Close profile menu"><X size={20} color={colors.textMuted} /></Pressable>
            </View>
            {[
              { label: "My Profile", icon: UserRound, path: profilePath },
              { label: "Settings", icon: Settings, path: role === "admin" ? "/(admin)/system" : profilePath },
              ...(role === "admin" ? [] : [{ label: "Help & Support", icon: HelpCircle, path: profilePath }]),
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Pressable key={item.label} onPress={() => { setProfileOpen(false); router.replace(item.path as never); }} style={styles.profileAction}>
                  <Icon size={18} color={colors.secondary} />
                  <Text style={[styles.profileActionText, { color: colors.text }]}>{item.label}</Text>
                  <ChevronRight size={16} color={colors.textMuted} />
                </Pressable>
              );
            })}
            <Pressable
              onPress={() => { setProfileOpen(false); void signOut(); }}
              style={[styles.profileAction, styles.signOutAction, { borderTopColor: colors.border }]}
            >
              <LogOut size={18} color={colors.error} />
              <Text style={[styles.profileActionText, { color: colors.error }]}>Sign Out</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 62, paddingHorizontal: 16, paddingBottom: 8, borderBottomWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brandButton: { flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0 },
  logoBox: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  brandTextWrap: { marginLeft: 9, flexShrink: 1 },
  brandTitle: { fontWeight: "900", fontSize: 15, letterSpacing: 0.4 },
  brandCaption: { fontSize: 11, fontWeight: "600", textTransform: "capitalize", maxWidth: 190 },
  headerActions: { flexDirection: "row", alignItems: "center", marginLeft: 8, gap: 8 },
  iconButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", right: -1, top: -1, minWidth: 17, height: 17, paddingHorizontal: 3, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  badgeText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
  avatar: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  smallAvatar: { width: 34, height: 34, borderRadius: 11 },
  avatarText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  modalRoot: { flex: 1, backgroundColor: "rgba(3, 7, 18, 0.48)", flexDirection: "row" },
  drawer: { flex: 1, maxWidth: 350, paddingHorizontal: 16 },
  drawerHeading: { paddingBottom: 16, borderBottomWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  drawerTitle: { fontWeight: "900", fontSize: 18, letterSpacing: 0.4 },
  drawerSubtitle: { fontSize: 12, marginTop: 3, maxWidth: 245 },
  closeButton: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  sectionLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 1, marginTop: 18, marginBottom: 8 },
  menuList: { paddingBottom: 12 },
  menuItem: { minHeight: 45, borderRadius: 12, paddingHorizontal: 11, flexDirection: "row", alignItems: "center", marginBottom: 2 },
  menuItemText: { flex: 1, marginLeft: 11, fontSize: 13, fontWeight: "600" },
  webTag: { borderWidth: 1, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2, fontSize: 8, fontWeight: "800", marginRight: 5 },
  menuCount: { fontSize: 11, fontWeight: "800", marginHorizontal: 5 },
  profileName: { fontWeight: "800", fontSize: 13 },
  profileEmail: { fontSize: 11, marginTop: 2 },
  popup: { width: "100%", maxWidth: 460, borderWidth: 1, borderRadius: 18, overflow: "hidden", alignSelf: "center", elevation: 12 },
  popupHeading: { padding: 14, borderBottomWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  popupTitleGroup: { flexDirection: "row", alignItems: "center", gap: 8 },
  popupTitle: { fontSize: 14, fontWeight: "800" },
  markReadButton: { flexDirection: "row", alignItems: "center", gap: 4, paddingRight: 6 },
  emptyNotifications: { textAlign: "center", paddingVertical: 28, fontSize: 13 },
  notificationItem: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  notificationTitle: { fontSize: 13, fontWeight: "700" },
  notificationBody: { fontSize: 12, marginTop: 3, lineHeight: 17 },
  notificationDate: { fontSize: 10, marginTop: 5 },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
  viewAllButton: { minHeight: 46, paddingHorizontal: 14, borderTopWidth: 1, alignItems: "center", justifyContent: "space-between", flexDirection: "row" },
  viewAllText: { fontSize: 12, fontWeight: "800" },
  profilePopup: { width: "100%", maxWidth: 430, borderRadius: 18, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 14, alignSelf: "center", elevation: 12 },
  profilePopupHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingBottom: 14 },
  rolePill: { alignSelf: "flex-start", overflow: "hidden", marginTop: 7, fontSize: 9, fontWeight: "800", paddingHorizontal: 7, paddingVertical: 3, borderRadius: 99 },
  profileAction: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 5 },
  profileActionText: { flex: 1, fontSize: 13, fontWeight: "600" },
  signOutAction: { marginTop: 5, borderTopWidth: 1, paddingTop: 8 },
  floatingAiButton: { position: "absolute", zIndex: 35, width: 58, height: 58, borderRadius: 29, borderWidth: 2, alignItems: "center", justifyContent: "center", elevation: 10, shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
});

