"use client";

// Mods / Plugins via Modrinth. Panel mengunduh jar lalu menulisnya ke
// plugins/ atau mods/ di volume server (loader & versi MC ditebak dari egg).

import { useCallback, useEffect, useRef, useState } from "react";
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

/** Logo proyek Modrinth; inisial sebagai cadangan bila kosong/gagal dimuat. */
function Logo({ hit }: { hit: Hit }) {
  const [bad, setBad] = useState(false);
  if (!hit.icon_url || bad) return <span className="fm-ico">{hit.title.slice(0, 1).toUpperCase()}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ikon dari CDN Modrinth
    <img
      src={`/api/img?u=${encodeURIComponent(hit.icon_url)}`}
      alt=""
      width={28}
      height={28}
      loading="lazy"
      onError={() => setBad(true)}
      style={{ borderRadius: 6, objectFit: "cover", flex: "0 0 auto" }}
    />
  );
}

/** Navigasi halaman: prev, jendela 5 nomor, next. */
function Pager({
  page,
  totalPages,
  busy,
  onGo,
}: {
  page: number;
  totalPages: number;
  busy: boolean;
  onGo: (p: number) => void;
}) {
  if (totalPages <= 1) return null;
  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
  const nums: number[] = [];
  for (let i = start; i < start + 5 && i <= totalPages; i++) nums.push(i);
  return (
    <div className="pager">
      <button type="button" className="ghost" disabled={busy || page <= 1} onClick={() => onGo(page - 1)}>
        prev
      </button>
      {nums.map((n) => (
        <button
          key={n}
          type="button"
          className={n === page ? "p" : "ghost"}
          disabled={busy}
          aria-current={n === page ? "page" : undefined}
          onClick={() => n !== page && onGo(n)}
        >
          {n}
        </button>
      ))}
      <button type="button" className="ghost" disabled={busy || page >= totalPages} onClick={() => onGo(page + 1)}>
        next
      </button>
    </div>
  );
}

export function ModsPanel({ uuid, kind }: { uuid: string; kind: "plugin" | "mod" | null }) {
  const { show } = useToast();
  const [target, setTarget] = useState<Target | null>(null);
  const [files, setFiles] = useState<InstalledFile[]>([]);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [popular, setPopular] = useState<Hit[]>([]);
  const [popTotal, setPopTotal] = useState(0);
  const [popPage, setPopPage] = useState(1);
  const [popBusy, setPopBusy] = useState(false);
  const POP_PER_PAGE = 10;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // null = belum dicek; array = hasil cek (kosong berarti tak ada jar di Modrinth).
  const [updates, setUpdates] = useState<UpdateInfo[] | null>(null);
  // Nomor urut pencarian: hasil lama yang datang terlambat dibuang.
  const seq = useRef(0);

  const loadPopular = useCallback(
    async (t: Extract<Target, { ok: true }>, page: number) => {
      setPopBusy(true);
      try {
        const r = await api<{ hits: Hit[]; total: number }>(
          `/api/wings/mods?uuid=${encodeURIComponent(uuid)}&op=popular&page=${page}&limit=${POP_PER_PAGE}` +
            `&kind=${t.kind}` +
            (t.loader ? `&loader=${encodeURIComponent(t.loader)}` : "") +
            (t.mc ? `&mc=${encodeURIComponent(t.mc)}` : ""),
        );
        setPopular(r.hits);
        setPopTotal(r.total);
        setPopPage(page);
      } catch {
        setPopular([]);
        setPopTotal(0);
      } finally {
        setPopBusy(false);
      }
    },
    [uuid],
  );

  const loadInstalled = useCallback(async () => {
    try {
      const r = await api<{ target: Target; installed: InstalledFile[] }>(
        `/api/wings/mods?uuid=${encodeURIComponent(uuid)}`,
      );
      setTarget(r.target);
      setFiles(r.installed);
      if (!r.target.ok) return;
      await loadPopular(r.target, 1);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [uuid, loadPopular]);

  useEffect(() => {
    void loadInstalled();
  }, [loadInstalled]);

  // Live search: debounce 300 ms, tanpa tombol Cari.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits(null);
      return;
    }
    const id = ++seq.current;
    setBusy("search");
    const t = setTimeout(async () => {
      try {
        const r = await api<{ hits: Hit[] }>(
          `/api/wings/mods?uuid=${encodeURIComponent(uuid)}&q=${encodeURIComponent(term)}`,
        );
        if (id === seq.current) setHits(r.hits);
      } catch (e) {
        if (id === seq.current) setError((e as Error).message);
      } finally {
        if (id === seq.current) setBusy(null);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, uuid]);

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
          placeholder={target.kind === "plugin" ? "cari plugin… (min 2 huruf)" : "cari mod… (min 2 huruf)"}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {busy === "search" ? (
          <span className="mut" style={{ fontSize: 12 }}>
            mencari…
          </span>
        ) : null}
        <span className="mut mono" style={{ fontSize: 11.5, marginLeft: "auto" }}>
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
                <Logo hit={h} />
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

      {hits === null && popular.length > 0 ? (
        <>
          <div className="ph2" style={{ padding: "12px 16px 0" }}>
            <h2>Sering dipakai</h2>
            <span className="s">
              {popTotal > 0 ? `${popTotal.toLocaleString("id-ID")} proyek` : "populer di Modrinth"}
            </span>
          </div>
          <div className="list">
            {popular.map((h) => (
              <div key={`pop-${h.slug}`} className="row">
                <span className="fm-name">
                  <Logo hit={h} />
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
          <Pager
            page={popPage}
            totalPages={Math.ceil(popTotal / POP_PER_PAGE)}
            busy={popBusy}
            onGo={(p) => target.ok && void loadPopular(target, p)}
          />
        </>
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
