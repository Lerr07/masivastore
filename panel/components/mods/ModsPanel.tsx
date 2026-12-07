"use client";

// Panel Mods: daftar jar terpasang + pencarian Modrinth + pasang/hapus.
// Dipakai dua tempat — tab Mods di halaman detail, dan halaman Mods/Plugins
// tingkat atas. Satu implementasi, bukan dua yang pelan-pelan berbeda.

import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { PLUGIN_LOADERS } from "@/components/detail/DetailTabs";
import { EmptyState, ErrorBanner } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { ServerRow } from "@/lib/types";

type ModsPayload = { jars?: string[]; index?: Record<string, string> };
type Hit = { slug: string; title: string; description?: string; downloads?: number; icon?: string };
type SearchPayload = { results?: Hit[] };

/** Ikon mod 28x28 — inisial dari judul bila Modrinth tidak punya gambar.
 *  Aset dimuat langsung dari cdn.modrinth.com (panel memang butuh internet untuk cari/pasang). */
function ModIcon({ hit, size = 28 }: { hit: Hit; size?: number }) {
  const letters = hit.title.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2)
    .map((w) => w[0]).join("").toUpperCase() || "?";
  if (!hit.icon) {
    return (
      <span className="mod-ic" style={{ width: size, height: size }} aria-hidden="true">
        {letters}
      </span>
    );
  }
  // src = URL ikon Modrinth (cdn.modrinth.com) — dilewatkan proxy panel agar
  // tetap tampil di jaringan yang memblokir CDN tersebut.
  const src = hit.icon ? `/api/mod-icon?url=${encodeURIComponent(hit.icon)}` : hit.icon;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- host CDN eksternal, panel LAN-first tapi halaman ini memang daring
    <img
      className="mod-ic"
      style={{ width: size, height: size }}
      src={src}
      alt=""
      loading="lazy"
      onError={(e) => {
        const el = e.currentTarget;
        el.replaceWith(Object.assign(document.createElement("span"), {
          className: "mod-ic",
          textContent: letters,
          style: `width:${size}px;height:${size}px`,
        }));
      }}
    />
  );
}

/** 146519411 → "146,5 jt" (id-ID, singkat). */
const fmtDownloads = (n?: number) => (n ? `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(".", ",").replace(",0", "")} jt unduhan` : "");

/** "lithium-fabric-0.26.4.jar" → nama "lithium-fabric", versi "0.26.4". */
function modParts(file: string) {
  const off = /\.jar\.disabled$/i.test(file);
  const base = String(file).replace(/\.jar(\.disabled)?$/i, "");
  const match = base.match(/^(.*?)-(\d[\w.+-]*)$/);
  return match ? { name: match[1], ver: match[2], off } : { name: base, ver: "", off };
}

const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export function ModsPanel({ row }: { row: ServerRow }) {
  const { confirm, ui } = useConfirmDialog();
  // paper/purpur memakai plugins (Bukkit/Spigot), bukan mods — label mengikuti loader.
  const loader = (row.status?.loader ?? "").toLowerCase();
  const isPlugin = PLUGIN_LOADERS.has(loader);
  const modWord = isPlugin ? "plugin" : "mod";
  const base = `/api/server/${encodeURIComponent(row.id)}`;
  const { show } = useToast();

  const { data, error, loading, reload } = useFetch<ModsPayload>(`${base}/mods`);
  const jars = data?.jars ?? [];

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  // Rekomendasi: populer per loader+versi server ini, diiris per halaman (8/halaman).
  const PAGE = 8;
  const [page, setPage] = useState(0);
  const popUrl = `${base}/mods/popular?limit=${PAGE}&offset=${page * PAGE}`;
  const { data: pop, error: popErr } = useFetch<SearchPayload & { more?: boolean }>(popUrl);
  const popular = pop?.results ?? [];
  const hasMore = pop?.more ?? false;
  const totalPages = Math.max(1, page + (hasMore ? 2 : 1));
  const pages = Array.from({ length: Math.min(totalPages, page + 5) }, (_, i) => i).filter(
    (i) => Math.abs(i - page) < 3 || i < 2 || i > totalPages - 3,
  );

  // Ikon daftar Terpasang: slug per jar dari index mods.json agent, di-lookup batch.
  type IconMap = Record<string, { title: string; icon: string }>;
  const slugByFile = (data?.index ?? {}) as Record<string, string>;
  // slug utk ikon: index (jar dipasang via panel) + tebak dari nama berkas utk jar manual,
  // mis. "lithium-fabric-0.13.6.jar" → "lithium-fabric", "fabric-api-…jar" → "fabric-api".
  const SLUG_FIX: Record<string, string> = {
    "ferritecore": "ferrite-core",
    "c2me": "c2me-fabric",
    "chunky-fabric": "chunky",
    "lithium-fabric": "lithium",
    "krypton-fabric": "krypton",
    "vmp": "vmp-fabric",
  };
  const guessSlug = (file: string) => {
    const raw = modParts(file).name.replace(/-fabric$|-mc[\d.]+$/i, "").toLowerCase();
    return SLUG_FIX[raw] ?? raw;
  };
  const wantSlugs = [
    ...new Set(
      jars.flatMap((f) => {
        const known = slugByFile[f];
        const guess = guessSlug(f);
        return known ? [known] : guess && !guess.match(/^[0-9]/) ? [guess] : [];
      }),
    ),
  ].slice(0, 40);
  const [icons, setIcons] = useState<IconMap>({});
  useEffect(() => {
    if (!wantSlugs.length) {
      setIcons({});
      return;
    }
    let alive = true;
    const qs = encodeURIComponent(wantSlugs.join(","));
    fetch(`${base}/mods/icons?slugs=${qs}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j: { icons?: IconMap }) => {
        if (alive && j.icons) setIcons(j.icons);
      })
      .catch(() => {
        /* ikon opsional */
      });
    return () => {
      alive = false;
    };
  }, [base, wantSlugs.join(",")]);

  const isInstalled = (slug: string) => jars.some((file) => norm(file).includes(norm(slug)));

  const shownHits = hits ?? [];
  const shownJars = jars;

  const search = async (q: string) => {
    const term = q.trim();
    if (!term) {
      setHits(null);
      return;
    }
    setSearching(true);
    try {
      const res = await jpost<SearchPayload>(`${base}/mods`, { op: "search", q: term });
      setHits(res.results ?? []);
    } catch (e) {
      show(`gagal mencari: ${(e as Error).message}`, "err");
      setHits([]);
    } finally {
      setSearching(false);
    }
  };

  // Live search (search-as-you-type) dengan debounce 400ms — tidak perlu tombol Cari.
  const searchRef = useRef(search);
  searchRef.current = search;
  useEffect(() => {
    const t = setTimeout(() => void searchRef.current(query), 400);
    return () => clearTimeout(t);
  }, [query]);

  const install = async (slug: string) => {
    setBusy(`install:${slug}`);
    try {
      const res = await jpost<{ output?: string }>(`${base}/mods`, { op: "install", slug });
      show(`terpasang: ${res.output ?? slug}`);
      reload();
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (name: string) => {
    if (
      !(await confirm({
        title: `Hapus ${name}?`,
        detail: "File mod dihapus dari server. Minecraft perlu restart agar benar-benar hilang.",
        confirmLabel: "Hapus mod",
        destructive: true,
      }))
    )
      return;
    setBusy(`delete:${name}`);
    try {
      const res = await jpost<{ output?: string }>(`${base}/mods`, { op: "delete", name });
      show(res.output || "dihapus");
      reload();
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {ui}
      <Panel title="Cari di Modrinth" sub={`untuk ${row.name} — hanya ${modWord} server side`}>
        <div className="pad">
          <div className="search" style={{ width: "100%" }}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isPlugin ? "Ketik untuk cari: essentials, luckperms, worldedit…" : "Ketik untuk cari: lithium, ferrite-core, spark…"}
              aria-label={`Cari ${modWord} di Modrinth`}
            />
          </div>
          {searching ? <p className="mut" style={{ margin: "6px 0 0" }}>Mencari…</p> : null}

          <div style={{ marginTop: 12 }}>
            {hits === null ? null : shownHits.length === 0 ? (
              <EmptyState
                title="Tidak ada hasil"
                message={`Tidak ada ${modWord} server side untuk versi dan loader server ini (${modWord} client side seperti Sodium/Iris tidak ditampilkan). Coba kata kunci lain.`}
              />
            ) : (
              <div style={{ display: "flex", flexDirection: "column" }}>
                {shownHits.map((hit) => (
                  <div className="srvrow" key={hit.slug}>
                    <ModIcon hit={hit} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="nm">
                        {hit.title} <span className="tag">{hit.slug}</span>
                      </div>
                      <div className="mut">
                        {hit.description || ""}
                        {hit.downloads ? ` · ${hit.downloads.toLocaleString("id-ID")} unduhan` : ""}
                      </div>
                    </div>
                    {isInstalled(hit.slug) ? (
                      <span className="tag on">terpasang</span>
                    ) : (
                      <button
                        type="button"
                        className="p"
                        onClick={() => void install(hit.slug)}
                        disabled={busy !== null}
                      >
                        {busy === `install:${hit.slug}` ? "…" : "Pasang"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Panel>

      <Panel title="Sering dipakai" sub={popular.length ? `populer di ${row.status?.loader ?? "loader"} ${row.status?.mc_version ?? ""}` : undefined}>
        {/* paginasi: ‹ 1 2 3 … › — kiri reset tidak perlu, grid pendek */}
        <div className="pad mod-grid">
          {popErr && !popular.length ? (
            <p className="mut" style={{ margin: 0, gridColumn: "1 / -1" }}>
              rekomendasi tidak termuat: {popErr} — panel ini butuh internet ke Modrinth
            </p>
          ) : null}
          {popular.map((hit) => (
            <div className="mod-card" key={hit.slug}>
              <ModIcon hit={hit} size={40} />
              <div style={{ minWidth: 0 }}>
                <div className="nm">{hit.title}</div>
                <div className="mut mod-desc">
                  {fmtDownloads(hit.downloads)}
                  {hit.description ? ` · ${hit.description}` : ""}
                </div>
                <div className="btns" style={{ marginTop: 8 }}>
                  {isInstalled(hit.slug) ? (
                    <span className="tag on">terpasang</span>
                  ) : (
                    <button
                      type="button"
                      className="p"
                      onClick={() => void install(hit.slug)}
                      disabled={busy !== null}
                    >
                      {busy === `install:${hit.slug}` ? "Memasang…" : "Pasang"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
          <nav className="pg" aria-label="Halaman rekomendasi" style={{ gridColumn: "1 / -1" }}>
            <button type="button" className="btn ghost" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>
              ‹ Kembali
            </button>
            {pages.map((i) => (
              <button
                key={i}
                type="button"
                className={i === page ? "btn p" : "btn"}
                aria-current={i === page ? "page" : undefined}
                onClick={() => setPage(i)}
              >
                {i + 1}
              </button>
            ))}
            <button type="button" className="btn ghost" onClick={() => setPage((p) => (hasMore ? p + 1 : p))} disabled={!hasMore}>
              Lanjut ›
            </button>
            <span className="mut">halaman {page + 1}</span>
          </nav>
        </div>
      </Panel>

      <Panel title="Terpasang" sub={jars.length ? `${jars.length} berkas` : undefined}>
        {error ? (
          <div className="pad">
            <ErrorBanner message={`Folder ${isPlugin ? "plugins" : "mods"} tidak terbaca: ${error}`} onRetry={reload} />
          </div>
        ) : null}

        {loading && jars.length === 0 ? (
          <div className="pad">
            <div className="skel" style={{ width: "60%" }} />
          </div>
        ) : jars.length === 0 ? (
          <EmptyState
            title={`Belum ada ${modWord} terpasang`}
            message={`Cari ${modWord} di panel atas, atau pilih versi Minecraft yang punya build untuk ${modWord} ini.`}
          />
        ) : (
          <ul className="list">
            {shownJars.map((file) => {
              const part = modParts(file);
              const slug = slugByFile[file] ?? guessSlug(file);
              const meta = slug ? icons[slug] : undefined;
              const hit: Hit | null = meta
                ? { slug, title: meta.title || part.name, description: "", icon: meta.icon || undefined }
                : null;
              return (
                <li key={file}>
                  {hit ? (
                    <ModIcon hit={hit} />
                  ) : (
                    <ModIcon hit={{ slug: part.name, title: part.name }} />
                  )}
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ fontFamily: "var(--mono)", fontSize: 11.5, fontWeight: 600 }}>{part.name}</b>
                  </span>
                  {part.ver ? (
                    <span
                      style={{
                        fontFamily: "var(--mono)",
                        fontSize: 11.5,
                        color: "var(--mut)",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {part.ver}
                    </span>
                  ) : null}
                  {part.off ? <span className="tag">nonaktif</span> : null}
                  <button
                    type="button"
                    className="d"
                    onClick={() => void remove(file)}
                    disabled={busy !== null}
                    title={`Hapus ${file}`}
                  >
                    {busy === `delete:${file}` ? "…" : "Hapus"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
