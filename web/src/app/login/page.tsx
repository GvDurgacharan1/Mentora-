"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  getMultiFactorResolver,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  TotpMultiFactorGenerator,
  type MultiFactorResolver,
} from "firebase/auth";
import { ArrowRight, GraduationCap, KeyRound, Lock, Mail } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { getFirebaseAuth, syncFirebaseSessionCookie } from "@/lib/firebase/client";
import { canRoleAccessRoute } from "@/lib/auth/validation";

function LoginFormContent() {
  const router = useRouter();
  const params = useSearchParams();
  const nextParam = params.get("next");
  const urlError = params.get("error");

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [mfaResolver, setMfaResolver] = useState<MultiFactorResolver | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    urlError === "account_restricted" || urlError === "account_suspended"
      ? "Your account has been suspended or restricted. Contact Mentora support."
      : null
  );

  const completeRoleRedirect = async (userId: string) => {
    const auth = getFirebaseAuth();
    const currentUser = auth?.currentUser;
    if (!auth || !currentUser || currentUser.uid !== userId) {
      setError("Your sign-in session could not be confirmed. Please try again.");
      setLoading(false);
      return;
    }
    const profile = await syncFirebaseSessionCookie(currentUser);

    if (!profile) {
      setError("Account profile not found. Complete registration first.");
      await signOut(auth);
      await syncFirebaseSessionCookie(null);
      setLoading(false);
      return;
    }

    if (profile.status === "suspended") {
      await signOut(auth);
      await syncFirebaseSessionCookie(null);
      router.push("/account-suspended");
      return;
    }

    if (profile.role === "admin" && profile.status !== "active") {
      await signOut(auth);
      await syncFirebaseSessionCookie(null);
      setError("Admin access requires an active administrator account.");
      setLoading(false);
      return;
    }

    const role = profile.role ?? "student";
    const safeNext =
      nextParam &&
      nextParam.startsWith("/") &&
      !nextParam.startsWith("//") &&
      canRoleAccessRoute(role, nextParam)
        ? nextParam
        : null;

    const destination =
      safeNext ??
      (role === "admin"
        ? "/admin/dashboard"
        : role === "teacher"
          ? "/teacher/dashboard"
          : "/student/dashboard");

    router.replace(destination);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const auth = getFirebaseAuth();
    if (!auth) {
      setError("Firebase Authentication is not configured in web/.env.local yet.");
      return;
    }

    const rawIdentifier = identifier.trim();
    if (!rawIdentifier) {
      setError("Please enter your email or username.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      let loginEmail = rawIdentifier.toLowerCase();
      if (rawIdentifier.startsWith("@") || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawIdentifier)) {
        const lookupRes = await fetch("/api/auth/resolve-identifier", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: rawIdentifier }),
        });
        const lookupData = (await lookupRes.json().catch(() => null)) as {
          email?: string;
          error?: string;
        } | null;
        if (!lookupRes.ok || !lookupData?.email) {
          setError(lookupData?.error || "Invalid username or password");
          setLoading(false);
          return;
        }
        loginEmail = lookupData.email;
      }

      const cred = await signInWithEmailAndPassword(auth, loginEmail, password);
      await completeRoleRedirect(cred.user.uid);
    } catch (err: unknown) {
      const fbErr = err as { code?: string; message?: string };
      if (fbErr?.code === "auth/multi-factor-auth-required") {
        const resolver = getMultiFactorResolver(auth, err as Parameters<typeof getMultiFactorResolver>[1]);
        setMfaResolver(resolver);
        setLoading(false);
        return;
      }
      setError(fbErr?.message || "Invalid email or password");
      setLoading(false);
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaResolver) return;
    setLoading(true);
    setError(null);
    try {
      const hint = mfaResolver.hints[0];
      const assertion = TotpMultiFactorGenerator.assertionForSignIn(hint.uid, mfaCode.trim());
      const cred = await mfaResolver.resolveSignIn(assertion);
      await completeRoleRedirect(cred.user.uid);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid 2FA verification code");
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setError("Firebase Authentication is not configured.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      await completeRoleRedirect(cred.user.uid);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google Sign-In failed");
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="rounded-3xl border border-blue-100 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-800 to-purple-600 text-white">
            <GraduationCap className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {mfaResolver ? "Two-Factor Verification" : "Welcome Back"}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {mfaResolver
              ? "Enter the 6-digit code from your authenticator app"
              : "Sign in to your Mentora account"}
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        )}

        {mfaResolver ? (
          <form onSubmit={handleMfaVerify} className="space-y-4">
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="6-digit authenticator code"
                className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button type="submit" disabled={loading} className="w-full rounded-xl bg-blue-700 py-3 text-sm font-bold text-white">
              {loading ? "Verifying..." : "Verify & Continue"}
            </button>
          </form>
        ) : (
          <>
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">Email or Username</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="you@university.edu or ananya.rao"
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold">Password</label>
                  <Link href="/forgot-password" className="text-xs font-medium text-blue-600 hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-600 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 py-3 text-sm font-bold text-white transition hover:bg-blue-800 disabled:opacity-60"
              >
                {loading ? "Signing In..." : "Sign In"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              OR
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Continue with Google
            </button>
          </>
        )}

        <div className="mt-6 flex items-center justify-between text-xs text-slate-500">
          <span>
            New here?{" "}
            <Link href="/register" className="font-semibold text-blue-600 hover:underline">
              Create account
            </Link>
          </span>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-[#F0F7FF] dark:bg-[#070B14]">
      <Navbar />
      <Suspense fallback={<div className="py-16 text-center text-sm">Loading login...</div>}>
        <LoginFormContent />
      </Suspense>
    </div>
  );
}
