"use client";

// Tab Versi: ganti versi Minecraft. Menulis env versi lalu jalankan reinstall egg
// (install ulang jar). Dunia, plugin, dan konfigurasi tidak disentuh.

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

export function VersionPanel({ uuid, software, current }: { uuid: string; software: string; current: string }) {
  const { show } = useToast();
  const [versions, setVersions] = useState<string[] | null>(null);
  const [pick, setPick] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ versions: string[] }>(`/api/wings/versions?software=${encodeURIComponent(software)}`);
      setVersions(r.versions);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [software]);

  useEffect(() => {
    void load();
  }, [load]);

  const apply = async () => {
    if (!pick || pick === current) return;
    if (!confirm(`Ganti versi ke ${pick}? Server akan diinstall ulang (jar diganti) dan harus restart.`)) return;
    setBusy(true);
    try {
      await api("/api/wings/server", {
        method: "PATCH",
        body: JSON.stringify({ uuid, mc_version: pick, reinstall: true }),
      });
      show(`versi ${pick} dipasang — start ulang server`);
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="pad mut" style={{ color: "var(--bad)" }}>{error}</p>;

  return (
    <div className="pad">
      <div className="node-form" style={{ display: "grid", gap: 12, maxWidth: 420 }}>
        <label>
          <span className="hint">Software</span>
          <input value={software} readOnly className="mono" />
        </label>
        <label>
          <span className="hint">Versi sekarang</span>
          <input value={current || "belum diset"} readOnly className="mono" />
        </label>
        <label>
          <span className="hint">Ganti ke versi</span>
          <select value={pick} onChange={(e) => setPick(e.target.value)} disabled={!versions || busy}>
            {!pick ? <option value="">— pilih —</option> : null}
            {versions === null ? (
              <option value={pick}>memuat…</option>
            ) : (
              versions.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))
            )}
          </select>
        </label>
        <div>
          <button type="button" className="p" disabled={busy || !pick || pick === current} onClick={() => void apply()}>
            {busy ? "memasang…" : "Ganti versi"}
          </button>
        </div>
      </div>
      <p className="mut" style={{ fontSize: 12 }}>
        Ganti versi = install ulang jar server (dunia, mod/plugin, dan server.properties tetap).
        World bisa rusak bila turun versi — backup dulu di tab Backup.
      </p>
    </div>
  );
}
