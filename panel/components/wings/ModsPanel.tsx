"use client";

// Mods / Plugins via Modrinth. Panel mengunduh jar lalu menulisnya ke
// plugins/ atau mods/ di volume server (loader & versi MC ditebak dari egg).

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";

type Target =
  | { ok: true; kind: "plugin" | "mod"; dir: string; loader: string | null; mc: string | null }
  | { ok: false; reason: string };

type Hit = {
  slug: string;
  title: string;
  description: string;
  icon_url: string | null;
  downloads: number;
  author: string;
};

type InstalledFile = { name: string; bytes: number; modified: string };
type UpdateInfo = { file: string; project: string | null; current: string; latest: string; update: boolean };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

function human(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)} jt`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)} rb`;
  return String(n);
}

export function ModsPanel({ uuid }: { uuid: string }) {
  const { show } = useToast();
  const [target, setTarget] = useState<Target | null>(null);
  const [files, setFiles] = useState<InstalledFile[]>([]);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // null = belum dicek; array = hasil cek (kosong berarti tak ada jar di Modrinth).
  const [updates, setUpdates] = useState<UpdateInfo[] | null>(null);

  const loadInstalled = useCallback(async () => {
    try {
      const r = await api<{ target: Target; installed: InstalledFile[] }>(
        `/api/wings/mods?uuid=${encodeURIComponent(uuid)}`,
      );
      setTarget(r.target);
      setFiles(r.installed);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [uuid]);

  useEffect(() => {
    void loadInstalled();
  }, [loadInstalled]);

  const doSearch = async () => {
    if (!q.trim()) return;
    setBusy("search");
    setError(null);
    try {
      const r = await api<{ hits: Hit[] }>(
        `/api/wings/mods?uuid=${encodeURIComponent(uuid)}&q=${encodeURIComponent(q.trim())}`,
      );
      setHits(r.hits);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const install = async (slug: string) => {
    setBusy(slug);
    try {
      const r = await api<{ file: string; version: string }>("/api/wings/mods", {
        method: "POST",
        body: JSON.stringify({ uuid, op: "install", slug }),
      });
      show(`${r.file} terpasang (${r.version})`);
      void loadInstalled();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (file: string) => {
    if (!confirm(`Hapus ${file} dari server?`)) return;
    setBusy(file);
    try {
      await api("/api/wings/mods", { method: "POST", body: JSON.stringify({ uuid, op: "delete", file }) });
      show("dihapus");
      void loadInstalled();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  };

  const checkUpd = async () => {
    setBusy("updates");
    setError(null);
    try {
      const r = await api<{ updates: UpdateInfo[] }>(`/api/wings/mods?uuid=${encodeURIComponent(uuid)}&op=updates`);
      setUpdates(r.updates);
      const n = r.updates.filter((u) => u.update).length;
      show(n ? `${n} berkas punya versi baru` : "semua sudah versi terbaru");
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  };

  const updateOne = async (u: UpdateInfo) => {
    if (!u.project) return;
    setBusy(u.file);
    try {
      const r = await api<{ file: string; version: string }>("/api/wings/mods", {
        method: "POST",
        body: JSON.stringify({ uuid, op: "update", slug: u.project, file: u.file }),
      });
      show(`${r.file} → ${r.version}`);
      setUpdates(null);
      void loadInstalled();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  };

  if (!target) return <p className="pad mut">memuat…</p>;

  if (!target.ok) {
    return (
      <div className="pad">
        <p className="mut">{target.reason}</p>
        <p className="mut" style={{ fontSize: 12 }}>
          Halaman ini bekerja untuk server Java ber-egg Paper/Purpur/Spigot (plugin) atau Fabric/Forge/NeoForge (mod).
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="fm-bar">
        <input
          className="search"
          placeholder={target.kind === "plugin" ? "cari plugin…" : "cari mod…"}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void doSearch()}
        />
        <button type="button" className="p" disabled={busy === "search"} onClick={() => void doSearch()}>
          {busy === "search" ? "mencari…" : "Cari"}
        </button>
        <span className="mut mono" style={{ fontSize: 11.5 }}>
          {target.loader ?? "loader?"}
          {target.mc ? ` · MC ${target.mc}` : ""} → {target.dir}/
        </span>
      </div>

      {error ? (
        <p className="pad mut" style={{ color: "var(--bad)" }}>
          {error}
        </p>
      ) : null}

      {hits !== null ? (
        <div className="list">
          {hits.length === 0 ? <p className="pad mut">tidak ada hasil</p> : null}
          {hits.map((h) => (
            <div key={h.slug} className="row">
              <span className="fm-name">
                <span className="fm-ico">{target.kind === "plugin" ? "▣" : "◆"}</span>
                <span>
                  <b>{h.title}</b>
                  <br />
                  <span className="mut" style={{ fontSize: 12 }}>
                    {h.description.slice(0, 110)}
                  </span>
                </span>
              </span>
              <span className="mut mono" style={{ marginLeft: "auto", fontSize: 12 }}>
                {human(h.downloads)}
              </span>
              <div className="btns">
                <button type="button" className="p" disabled={busy === h.slug} onClick={() => void install(h.slug)}>
                  {busy === h.slug ? "memasang…" : "Pasang"}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="ph2" style={{ padding: "12px 16px 0" }}>
        <h2>Terpasang</h2>
        <span className="s">{files.length} berkas</span>
        <div className="right">
          <button type="button" className="ghost" disabled={busy === "updates" || files.length === 0} onClick={() => void checkUpd()}>
            {busy === "updates" ? "memeriksa…" : "Cek update"}
          </button>
        </div>
      </div>
      {files.length === 0 ? (
        <p className="pad mut">belum ada {target.kind === "plugin" ? "plugin" : "mod"} di {target.dir}/</p>
      ) : (
        <div className="list">
          {files.map((f) => {
            const u = updates?.find((x) => x.file === f.name);
            return (
              <div key={f.name} className="row">
                <div className="nm">
                  <b className="mono" style={{ fontSize: 12.5 }}>
                    {f.name}
                  </b>
                  <span>
                    {(f.bytes / 1024 / 1024).toFixed(2)} MB
                    {f.modified ? ` · ${new Date(f.modified).toLocaleDateString("id-ID")}` : ""}
                    {u ? ` · ${u.current}${u.update ? ` → ${u.latest}` : " (terbaru)"}` : ""}
                  </span>
                </div>
                <div className="btns">
                  {u?.update && u.project ? (
                    <button type="button" className="p" disabled={busy === f.name} onClick={() => void updateOne(u)}>
                      {busy === f.name ? "memperbarui…" : "Perbarui"}
                    </button>
                  ) : null}
                  <button type="button" className="d" disabled={busy === f.name} onClick={() => void remove(f.name)}>
                    Hapus
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="pad mut" style={{ fontSize: 12 }}>
        Perubahan berlaku setelah server di-restart.
      </p>
    </div>
  );
}
