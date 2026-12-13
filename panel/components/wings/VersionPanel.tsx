"use client";

// Tab Versi: ganti versi Minecraft dan docker image. Menulis env versi / kolom
// image lalu jalankan reinstall egg (install ulang jar). Dunia, plugin, dan
// konfigurasi tidak disentuh.

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { useTasks } from "@/components/providers/TaskProvider";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

/** "fabric" → "Fabric". Label yang dibaca klien, bukan kunci internal. */
function softwareLabel(sw: string): string {
  const map: Record<string, string> = {
    paper: "Paper (Java, plugin)",
    purpur: "Purpur (Java, plugin)",
    spigot: "Spigot (Java, plugin)",
    bukkit: "Bukkit (Java, plugin)",
    vanilla: "Vanilla (Java)",
    fabric: "Fabric (Java, mod)",
    forge: "Forge (Java, mod)",
    neoforge: "NeoForge (Java, mod)",
    quilt: "Quilt (Java, mod)",
    velocity: "Velocity (proxy)",
    bungeecord: "BungeeCord (proxy)",
    bedrock: "Bedrock",
  };
  return map[sw] ?? sw;
}

export function VersionPanel({
  uuid,
  software,
  current,
  images = [],
  image = "",
  canManage = false,
}: {
  uuid: string;
  software: string;
  current: string;
  images?: string[];
  image?: string;
  canManage?: boolean;
}) {
  const { show } = useToast();
  const tasks = useTasks();
  const [versions, setVersions] = useState<string[] | null>(null);
  const [pick, setPick] = useState(current);
  const [img, setImg] = useState(image);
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

  const versionChanged = Boolean(pick) && pick !== current;
  const imageChanged = Boolean(img) && img !== image;
  const dirty = versionChanged || imageChanged;

  const apply = async () => {
    if (!dirty) return;
    const parts = [versionChanged ? `versi ${pick}` : null, imageChanged ? `image ${img}` : null].filter(Boolean).join(" + ");
    if (!confirm(`Pasang ${parts}? Server diinstall ulang (jar diganti) dan harus di-restart.`)) return;
    setBusy(true);
    const id = tasks.start("Pasang ulang", parts);
    try {
      await api("/api/wings/server", {
        method: "PATCH",
        body: JSON.stringify({
          uuid,
          ...(versionChanged ? { mc_version: pick } : {}),
          ...(imageChanged ? { image: img } : {}),
          reinstall: true,
        }),
      });
      tasks.finish(id, true, "jalankan Start/Restart");
      show(`${parts} dipasang — start ulang server`);
    } catch (e) {
      tasks.finish(id, false, (e as Error).message);
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="pad mut" style={{ color: "var(--bad)" }}>{error}</p>;

  // Opsi image: gabungan daftar egg + image yang sedang dipakai (bisa tak ada di egg).
  const imageOpts = [...new Set([image, ...images].filter(Boolean))];

  return (
    <div className="pad">
      <div className="node-form" style={{ display: "grid", gap: 12, maxWidth: 420 }}>
        <label>
          <span className="hint">Software</span>
          <input value={softwareLabel(software)} readOnly />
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
        {canManage ? (
          <label>
            <span className="hint">Docker image</span>
            <input
              list="versi-images"
              value={img}
              onChange={(e) => setImg(e.target.value.trim())}
              placeholder="ghcr.io/pterodactyl/yolks:java_21"
              className="mono"
              disabled={busy}
            />
            <datalist id="versi-images">
              {imageOpts.map((i) => (
                <option key={i} value={i} />
              ))}
            </datalist>
            <span className="hint">Boleh image apa pun yang memuat Java — ketik bebas bila tidak ada di daftar egg.</span>
          </label>
        ) : (
          <label>
            <span className="hint">Docker image</span>
            <input value={image || "bawaan egg"} readOnly className="mono" />
          </label>
        )}
        <div>
          <button type="button" className="p" disabled={busy || !dirty} onClick={() => void apply()}>
            {busy ? "memasang…" : "Pasang & reinstall"}
          </button>
        </div>
      </div>
      <p className="mut" style={{ fontSize: 12 }}>
        Ganti versi/image = install ulang jar server (dunia, mod/plugin, dan server.properties tetap).
        World bisa rusak bila turun versi — backup dulu di tab Backup.
      </p>
    </div>
  );
}
