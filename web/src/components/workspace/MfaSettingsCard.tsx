"use client";

import React, { useEffect, useState } from "react";
import {
  multiFactor,
  onAuthStateChanged,
  TotpMultiFactorGenerator,
  type MultiFactorInfo,
  type TotpSecret,
} from "firebase/auth";
import { doc, updateDoc } from "firebase/firestore";
import { CheckCircle2, KeyRound, ShieldCheck, ShieldOff } from "lucide-react";
import { getFirebaseAuth, getFirebaseDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";

export function MfaSettingsCard({ userId }: { userId: string }) {
  const [factors, setFactors] = useState<MultiFactorInfo[]>([]);
  const [enrolling, setEnrolling] = useState(false);
  const [totpSecretObj, setTotpSecretObj] = useState<TotpSecret | null>(null);
  const [qrUri, setQrUri] = useState<string | null>(null);
  const [secretKey, setSecretKey] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadFactors = () => {
    const auth = getFirebaseAuth();
    if (!auth?.currentUser) return;
    setFactors(multiFactor(auth.currentUser).enrolledFactors ?? []);
  };

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    loadFactors();
    const unsub = onAuthStateChanged(auth, (user) => {
      setFactors(user ? multiFactor(user).enrolledFactors ?? [] : []);
    });
    return () => unsub();
  }, []);

  const totpFactor = factors.find((f) => f.factorId === TotpMultiFactorGenerator.FACTOR_ID) || factors[0];

  const startEnrollment = async () => {
    const auth = getFirebaseAuth();
    if (!auth?.currentUser) {
      setErr("Sign in with an active Firebase session to configure 2FA.");
      return;
    }
    setEnrolling(true);
    setErr(null);
    setMsg(null);
    try {
      const mfaUser = multiFactor(auth.currentUser);
      const session = await mfaUser.getSession();
      const secret = await TotpMultiFactorGenerator.generateSecret(session);
      const uri = secret.generateQrCodeUrl(auth.currentUser.email || "user@mentora.edu", "MENTORA");
      setTotpSecretObj(secret);
      setQrUri(uri);
      setSecretKey(secret.secretKey);
    } catch (e) {
      setErr(
        e instanceof Error
          ? `${e.message} (Requires Firebase Authentication Identity Platform upgrade for TOTP MFA.)`
          : "Could not start Firebase 2FA enrollment."
      );
    } finally {
      setEnrolling(false);
    }
  };

  const verifyEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    const auth = getFirebaseAuth();
    const db = getFirebaseDb();
    if (!auth?.currentUser || !totpSecretObj || !code.trim()) return;

    setEnrolling(true);
    setErr(null);
    try {
      const assertion = TotpMultiFactorGenerator.assertionForEnrollment(totpSecretObj, code.trim());
      await multiFactor(auth.currentUser).enroll(assertion, "MENTORA Authenticator");
      if (db) {
        await updateDoc(doc(db, COLLECTIONS.PROFILES, userId), {
          mfa_enabled: true,
          updated_at: new Date().toISOString(),
        });
      }
      setTotpSecretObj(null);
      setQrUri(null);
      setSecretKey(null);
      setCode("");
      setMsg("Two-Factor Authentication (Firebase TOTP) is now active on your account.");
      loadFactors();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to verify 2FA code");
    } finally {
      setEnrolling(false);
    }
  };

  const disableMfa = async (uid: string) => {
    const auth = getFirebaseAuth();
    const db = getFirebaseDb();
    if (!auth?.currentUser) return;
    setEnrolling(true);
    setErr(null);
    try {
      await multiFactor(auth.currentUser).unenroll(uid);
      if (db) {
        await updateDoc(doc(db, COLLECTIONS.PROFILES, userId), {
          mfa_enabled: false,
          updated_at: new Date().toISOString(),
        });
      }
      setMsg("Two-Factor Authentication has been disabled.");
      loadFactors();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not disable 2FA");
    } finally {
      setEnrolling(false);
    }
  };

  return (
    <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Two-Factor Authentication (Optional 2FA)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Protect your MENTORA account with an authenticator app (Google Authenticator / Authy).
            </p>
          </div>
        </div>
        {totpFactor ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" /> Enabled
          </span>
        ) : (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Not Enabled
          </span>
        )}
      </div>

      {err && <div className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{err}</div>}
      {msg && <div className="mt-4 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{msg}</div>}

      {totpFactor ? (
        <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-800">
          <div className="text-xs">
            <p className="font-semibold">{totpFactor.displayName || "MENTORA Authenticator"}</p>
            <p className="text-slate-500">TOTP Multi-Factor active</p>
          </div>
          <button
            type="button"
            disabled={enrolling}
            onClick={() => disableMfa(totpFactor.uid)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400"
          >
            <ShieldOff className="h-3.5 w-3.5" />
            Disable 2FA
          </button>
        </div>
      ) : qrUri ? (
        <form onSubmit={verifyEnrollment} className="mt-4 space-y-3 rounded-xl border border-blue-100 p-4 dark:border-slate-800">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            1. Add this setup key to your authenticator app (or scan the TOTP URI):
          </p>
          {secretKey && (
            <div className="rounded-lg bg-slate-100 p-2 font-mono text-xs break-all dark:bg-slate-950">
              Secret: {secretKey}
            </div>
          )}
          <div className="rounded-lg bg-slate-50 p-2 font-mono text-[11px] break-all text-slate-600 dark:bg-slate-950 dark:text-slate-400">
            URI: {qrUri}
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1">
              <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Enter 6-digit code"
                className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={enrolling}
              className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white"
            >
              {enrolling ? "Verifying..." : "Activate 2FA"}
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-4">
          <button
            type="button"
            disabled={enrolling}
            onClick={startEnrollment}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {enrolling ? "Preparing..." : "Enable Authenticator 2FA"}
          </button>
        </div>
      )}
    </div>
  );
}
