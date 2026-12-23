import type { NextConfig } from "next";

const configuredJitsiDomain = process.env.NEXT_PUBLIC_JITSI_DOMAIN?.trim() || "meet.jit.si";
const jitsiOrigin = (() => {
  try {
    const url = new URL(
      configuredJitsiDomain.startsWith("http")
        ? configuredJitsiDomain
        : `https://${configuredJitsiDomain}`
    );
    return url.origin;
  } catch {
    return "https://meet.jit.si";
  }
})();

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: `camera=(self "${jitsiOrigin}"), microphone=(self "${jitsiOrigin}"), display-capture=(self "${jitsiOrigin}"), geolocation=()`,
  },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
  },
];

const nextConfig: NextConfig = {
  distDir: process.env.MENTORA_NEXT_DIST_DIR || ".next",
  devIndicators: false,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ["lucide-react", "firebase", "firebase/auth", "firebase/firestore"],
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "firebasestorage.googleapis.com" },
      { protocol: "https", hostname: "storage.googleapis.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
