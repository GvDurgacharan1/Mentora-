"use client";

import React, { useState } from "react";
import { Camera } from "lucide-react";
import { doc, updateDoc } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { getFirebaseDb, getFirebaseStorage } from "@/lib/firebase/client";
import { COLLECTIONS, STORAGE_BUCKETS } from "@/lib/firebase/collections";

interface SettingRow {
  key: string;
  value: unknown;
  description: string;
}

export function AdminSettingsClient({
  adminId,
  initialAvatarUrl,
  initialSettings,
}: {
  adminId: string;
  initialAvatarUrl: string;
  initialSettings: SettingRow[];
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(initialSettings.map((s) => [s.key, JSON.stringify(s.value, null, 2)]))
  );
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState("");

  const uploadAvatar = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      setAvatarError("Choose an image up to 5 MB.");
      return;
    }
    const db = getFirebaseDb();
    const storage = getFirebaseStorage();
    if (!db || !storage) {
      setAvatarError("Firebase Storage is not configured.");
      return;
    }
    setAvatarBusy(true);
    setAvatarError("");
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${STORAGE_BUCKETS.AVATARS_PREFIX}/${adminId}/avatar_${Date.now()}.${ext}`;
      const storageRef = ref(storage, path);
      await uploadBytes(storageRef, file, { contentType: file.type });
      const url = await getDownloadURL(storageRef);
      await updateDoc(doc(db, COLLECTIONS.PROFILES, adminId), { avatar_url: url, updated_at: new Date().toISOString() });
      setAvatarUrl(url);
    } catch (error) {
      setAvatarError(error instanceof Error ? error.message : "Profile photo upload failed.");
    } finally {
      setAvatarBusy(false);
    }
  };

  const saveSettingValue = async (key: string, parsed: unknown, description?: string) => {
    setSavingKey(key);
    setMsg(null);
    const res = await fetch("/api/admin/operations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "setting_update",
        key,
        value: parsed,
        description,
      }),
    });
    const data = await res.json();
    setSavingKey(null);
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || `Could not save ${key}` });
      return;
    }
    setValues((p) => ({ ...p, [key]: JSON.stringify(parsed, null, 2) }));
    setSettings((p) => {
      const exists = p.some((x) => x.key === key);
      if (!exists) return [...p, { key, value: parsed, description: description || "" }];
      return p.map((x) => (x.key === key ? { ...x, value: parsed } : x));
    });
    setMsg({ type: "ok", text: `Saved setting: ${key}` });
  };

  const saveJson = async (key: string) => {
    try {
      const parsed = JSON.parse(values[key]);
      await saveSettingValue(key, parsed);
    } catch {
      setMsg({ type: "err", text: `Invalid JSON syntax in ${key}` });
    }
  };

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-blue-700 to-purple-600 text-lg font-bold text-white">
          {avatarUrl ? <img src={avatarUrl} alt="Admin profile" className="h-full w-full object-cover" /> : "A"}
        </div>
        <label className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold dark:border-slate-700 ${avatarBusy ? "opacity-60" : "hover:bg-slate-50 dark:hover:bg-slate-800"}`}>
          <Camera className="h-3.5 w-3.5" /> {avatarBusy ? "Uploading…" : "Upload profile photo"}
          <input type="file" accept="image/*" disabled={avatarBusy} className="hidden" onChange={(event) => void uploadAvatar(event.target.files?.[0])} />
        </label>
        {avatarError && <span className="basis-full text-xs text-red-600">{avatarError}</span>}
      </section>
      {msg && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium ${
            msg.type === "ok"
              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
              : "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300"
          }`}
        >
          {msg.text}
        </div>
      )}

      {settings.map((s) => (
        <div
          key={s.key}
          className="space-y-2 rounded-2xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono text-sm font-bold">{s.key}</div>
              <div className="text-xs text-slate-500">{s.description}</div>
            </div>
            <button
              type="button"
              disabled={savingKey === s.key}
              onClick={() => saveJson(s.key)}
              className="rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {savingKey === s.key ? "Saving..." : "Save Configuration"}
            </button>
          </div>
          <textarea
            rows={4}
            value={values[s.key] ?? ""}
            onChange={(e) => setValues((p) => ({ ...p, [s.key]: e.target.value }))}
            className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
        </div>
      ))}
    </div>
  );
}
