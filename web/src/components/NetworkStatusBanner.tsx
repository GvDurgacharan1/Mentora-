"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";

/**
 * Monitors browser connectivity events and active health reachability,
 * presenting a clear recovery overlay/banner when internet is disconnected.
 */
export function NetworkStatusBanner() {
  const [isOnline, setIsOnline] = useState(true);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const verifyConnection = async () => {
    setRetrying(true);
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      setIsOnline(res.ok);
    } catch {
      setIsOnline(false);
    } finally {
      setRetrying(false);
    }
  };

  if (isOnline) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="sticky top-0 z-50 border-b border-red-300 bg-red-600 px-4 py-3 text-white shadow-md"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <WifiOff className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold">Internet Disconnected</p>
            <p className="text-xs text-red-100">
              You appear to be offline. Live booking updates, messaging, and video classrooms will resume automatically once reconnected.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={verifyConnection}
          disabled={retrying}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-bold text-red-700 shadow-sm transition hover:bg-red-50 disabled:opacity-70"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${retrying ? "animate-spin" : ""}`} />
          {retrying ? "Checking..." : "Retry Connection"}
        </button>
      </div>
    </div>
  );
}
