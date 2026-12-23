import { NextResponse, type NextRequest } from "next/server";
import { decodeSessionCookieHint, SESSION_COOKIE_NAME } from "@/lib/firebase/sessionHint";

const PROTECTED_PREFIXES = ["/student", "/teacher", "/admin"];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function resolveAllowedApiOrigin(origin: string | null): string | null {
  if (!origin) return null;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.startsWith("192.168.") ||
      host.startsWith("10.") ||
      host.endsWith(".vercel.app") ||
      host.endsWith(".web.app") ||
      host.endsWith(".firebaseapp.com")
    ) {
      return origin;
    }
    const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    if (configured && origin === configured.replace(/\/$/, "")) {
      return origin;
    }
  } catch {
    return null;
  }
  return null;
}

function applyApiCorsHeaders(headers: Headers, allowedOrigin: string | null) {
  if (allowedOrigin) {
    headers.set("Access-Control-Allow-Origin", allowedOrigin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Vary", "Origin");
  }
  headers.set("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/")) {
    const allowedOrigin = resolveAllowedApiOrigin(request.headers.get("origin"));
    if (request.method === "OPTIONS") {
      const preflight = new NextResponse(null, { status: 204 });
      applyApiCorsHeaders(preflight.headers, allowedOrigin);
      return preflight;
    }
    const response = NextResponse.next({
      request: { headers: request.headers },
    });
    applyApiCorsHeaders(response.headers, allowedOrigin);
    return response;
  }

  if (pathname === "/admin/login") {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    if (!loginUrl.searchParams.has("next")) {
      loginUrl.searchParams.set("next", "/admin/dashboard");
    }
    return NextResponse.redirect(loginUrl);
  }

  const isProtected = PROTECTED_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix));
  if (!isProtected) {
    return NextResponse.next();
  }

  const rawSession = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const hint = decodeSessionCookieHint(rawSession);

  if (!hint) {
    const redirectUrl = new URL("/login", request.url);
    redirectUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(redirectUrl);
  }

  // Fast-path role hint redirect if custom claims are present in the Firebase session JWT;
  // Full cryptographic verifySessionCookie(cookie, true) + Firestore profile checks execute in requireRole().
  if (hint.role) {
    if (matchesPrefix(pathname, "/admin") && hint.role !== "admin") {
      return NextResponse.redirect(new URL(`/${hint.role}/dashboard`, request.url));
    }
    if (matchesPrefix(pathname, "/teacher") && hint.role !== "teacher" && hint.role !== "admin") {
      return NextResponse.redirect(new URL(`/${hint.role}/dashboard`, request.url));
    }
    if (matchesPrefix(pathname, "/student") && hint.role !== "student" && hint.role !== "admin") {
      return NextResponse.redirect(new URL(`/${hint.role}/dashboard`, request.url));
    }
  }

  return NextResponse.next({
    request: { headers: request.headers },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
