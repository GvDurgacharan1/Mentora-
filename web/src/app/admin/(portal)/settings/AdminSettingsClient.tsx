"use client";

import React, { useState } from "react";

interface SettingRow {
  key: string;
  value: unknown;
  description: string;
}

export function AdminSettingsClient({
  initialSettings,
}: {
  adminId?: string;
  initialSettings: SettingRow[];
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(initialSettings.map((s) => [s.key, JSON.stringify(s.value, null, 2)]))
  );
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);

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
