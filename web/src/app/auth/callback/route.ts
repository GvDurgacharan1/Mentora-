import { NextResponse } from "next/server";
import { roleHomePath } from "@/lib/auth/guards";
import { canRoleAccessRoute } from "@/lib/auth/validation";
import { getVerifiedServerSession } from "@/lib/firebase/session";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const next = searchParams.get("next");

  const session = await getVerifiedServerSession(request);
  if (!session.configured) {
    return NextResponse.redirect(`${origin}/login?error=firebase_unconfigured`);
  }

  if (!session.uid || !session.profile) {
    return NextResponse.redirect(`${origin}/login`);
  }

  if (session.profile.status === "suspended") {
    return NextResponse.redirect(`${origin}/login?error=account_suspended`);
  }

  const role = session.profile.role;
  const safeNext =
    next && next.startsWith("/") && !next.startsWith("//") && canRoleAccessRoute(role, next)
      ? next
      : null;
  const target = safeNext ?? roleHomePath(role);
  return NextResponse.redirect(`${origin}${target}`);
}
