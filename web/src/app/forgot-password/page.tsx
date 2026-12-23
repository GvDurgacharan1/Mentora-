"use client";

import React, { useState } from "react";
import Link from "next/link";
import { sendPasswordResetEmail } from "firebase/auth";
import { Mail } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { getFirebaseAuth } from "@/lib/firebase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const auth = getFirebaseAuth();
    if (!auth) {
      setError("Firebase Authentication is not configured.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim(), {
        url: `${window.location.origin}/reset-password`,
      });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send reset link");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F7FF] dark:bg-[#070B14]">
      <Navbar />
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-3xl border border-blue-100 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h1 className="text-2xl font-extrabold">Forgot Password</h1>
          <p className="mt-1 text-sm text-slate-500">Enter your account email to receive a Firebase password reset link.</p>
          {sent ? (
            <div className="mt-6 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              Password recovery link sent to <strong>{email}</strong>.
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {error && <div className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@mentora.edu"
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <button type="submit" disabled={loading} className="w-full rounded-xl bg-blue-700 py-3 text-sm font-bold text-white">
                {loading ? "Sending..." : "Send Reset Link"}
              </button>
            </form>
          )}
          <div className="mt-4 text-center text-xs">
            <Link href="/login" className="font-semibold text-blue-600 hover:underline">Back to Login</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
