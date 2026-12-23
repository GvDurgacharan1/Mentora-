import { redirect } from "next/navigation";
import { getVerifiedServerSession } from "@/lib/firebase/session";
import type { Profile, UserRole } from "@/types/database";

export function roleHomePath(role: UserRole): string {
  switch (role) {
    case "admin":
      return "/admin/dashboard";
    case "teacher":
      return "/teacher/dashboard";
    default:
      return "/student/dashboard";
  }
}

export async function getSessionProfile(): Promise<{
  userId: string | null;
  profile: Profile | null;
  configured: boolean;
}> {
  const session = await getVerifiedServerSession();
  return {
    userId: session.uid,
    profile: session.profile,
    configured: session.configured,
  };
}

export async function requireRole(allowedRoles: UserRole[]): Promise<Profile> {
  const { profile, configured } = await getSessionProfile();

  if (!configured || !profile) {
    redirect("/login");
  }

  if (profile.status === "suspended") {
    redirect("/account-suspended");
  }

  if (profile.role === "admin" && profile.status !== "active") {
    redirect("/login?error=account_restricted");
  }

  if (!allowedRoles.includes(profile.role)) {
    redirect(roleHomePath(profile.role));
  }

  return profile;
}
