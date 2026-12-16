// Modrinth API (publik, tanpa token) + deteksi jenis server dari egg.
//
// Pencarian/pemasangan dilakukan PANEL, bukan agent: panel yang punya internet
// dan panel yang memegang volume server, jadi jar bisa ditulis langsung ke
// plugins/ atau mods/ tanpa perantara.

import { promises as fs } from "node:fs";
import path from "node:path";
import type { WingsServer } from "./wings";
import { loaderOf } from "./mcKind";

const API = "https://api.modrinth.com/v2";
const UA = "masivastore-panel/2.0 (self-hosted panel)";

export type ModKind = "plugin" | "mod";

export type ModsTarget =
  | { ok: true; kind: ModKind; dir: string; loader: string | null; mc: string | null }
  | { ok: false; reason: string };

/** Tebak folder + loader dari nama egg/image. Bedrock/vanilla → tidak didukung. */
export function modsTarget(srv: WingsServer): ModsTarget {
  const hay = `${srv.egg.name} ${srv.name} ${srv.image} ${srv.env?.MC_VERSION ?? ""}`;
  const env = srv.env ?? {};
  // Sisa kunci versi dari software lain (mis. MINECRAFT_VERSION pada server
  // Fabric) tidak boleh menang atas kunci yang benar-benar dipakai egg.
  const declared = new Set((srv.egg.json.variables ?? []).map((v) => v.env_variable));
  const order = ["MC_VERSION", "MINECRAFT_VERSION", "BEDROCK_VERSION", "VANILLA_VERSION", "DL_VERSION", "SERVER_VERSION", "VERSION"];
  const key = order.find((k) => declared.has(k) && env[k]) ?? order.find((k) => env[k]);
  const mc = key ? (env[key] ?? null) : null;

  const hit = loaderOf(hay);
  if (!hit) {
    return hay.toLowerCase().includes("bedrock")
      ? { ok: false, reason: "Server Bedrock tidak memakai jar — mod/plugin Java tidak berlaku." }
      : { ok: false, reason: "Jenis server tidak mendukung mod/plugin Java (Vanilla/generik)." };
  }
  return { ok: true, kind: hit.kind, dir: hit.dir, loader: hit.loader, mc };
}

/**
 * Facet katalog: hanya proyek yang JALAN DI SERVER.
 *
 * `server_side:unsupported` = mod klien murni (sodium, iris, xaero) — memasangnya
 * di server cuma menambah jar yang tidak pernah dimuat. Panel ini panel server,
 * jadi pilihan yang pasti sia-sia dibuang di sumbernya, bukan diberi label.
 */
function serverFacets(kind: ModKind, loader?: string | null): string[][] {
  const facets: string[][] = [[`project_type:${kind}`]];
  if (loader) facets.push([`categories:${loader}`]);
  facets.push(["server_side:required", "server_side:optional"]);
  return facets;
}

export type SearchHit = {
  slug: string;
  title: string;
  description: string;
  icon_url: string | null;
  downloads: number;
  author: string;
  project_type: string;
};

export async function search(opts: {
  q: string;
  kind: ModKind;
  loader?: string | null;
  mc?: string | null;
  limit?: number;
}): Promise<SearchHit[]> {
  const facets = serverFacets(opts.kind, opts.loader);
  if (opts.mc) facets.push([`versions:${opts.mc}`]);
  const url = new URL(`${API}/search`);
  url.searchParams.set("query", opts.q);
  url.searchParams.set("limit", String(Math.min(20, opts.limit ?? 12)));
  url.searchParams.set("index", "relevance");
  url.searchParams.set("facets", JSON.stringify(facets));

  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Modrinth search ${res.status}`);
  const j = (await res.json()) as { hits?: Array<Record<string, unknown>> };
  return (j.hits ?? []).map((h) => ({
    slug: String(h.slug ?? ""),
    title: String(h.title ?? h.slug ?? ""),
    description: String(h.description ?? ""),
    icon_url: typeof h.icon_url === "string" ? h.icon_url : null,
    downloads: Number(h.downloads ?? 0),
    author: String(h.author ?? ""),
    project_type: String(h.project_type ?? ""),
  }));
}

/** Katalog rekomendasi: proyek terpopuler (index downloads) untuk loader+versi server. */
export async function popular(opts: {
  kind: ModKind;
  loader?: string | null;
  mc?: string | null;
  limit?: number;
  offset?: number;
}): Promise<{ hits: SearchHit[]; total: number }> {
  const facets = serverFacets(opts.kind, opts.loader);
  if (opts.mc) facets.push([`versions:${opts.mc}`]);
  const url = new URL(`${API}/search`);
  url.searchParams.set("limit", String(Math.min(20, opts.limit ?? 10)));
  url.searchParams.set("offset", String(Math.max(0, opts.offset ?? 0)));
  url.searchParams.set("index", "downloads");
  url.searchParams.set("facets", JSON.stringify(facets));
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Modrinth search ${res.status}`);
  const j = (await res.json()) as { hits?: Array<Record<string, unknown>>; total_hits?: number };
  const hits = (j.hits ?? []).map((h) => ({
    slug: String(h.slug ?? ""),
    title: String(h.title ?? h.slug ?? ""),
    description: String(h.description ?? ""),
    icon_url: typeof h.icon_url === "string" ? h.icon_url : null,
    downloads: Number(h.downloads ?? 0),
    author: String(h.author ?? ""),
    project_type: String(h.project_type ?? ""),
  }));
  return { hits, total: Number(j.total_hits ?? hits.length) };
}

type VersionFile = { url: string; filename: string; size: number; primary?: boolean };

type Version = {
  id: string;
  name: string;
  version_number: string;
  version_type: string;
  game_versions: string[];
  loaders: string[];
  files: VersionFile[];
};

/** Versi terbaru yang cocok dengan loader + versi MC. */
export async function pickVersion(slug: string, loader?: string | null, mc?: string | null): Promise<Version> {
  const url = new URL(`${API}/project/${encodeURIComponent(slug)}/version`);
  if (loader) url.searchParams.set("loaders", JSON.stringify([loader]));
  if (mc) url.searchParams.set("game_versions", JSON.stringify([mc]));
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    // Modrinth menjawab 404 baik untuk proyek yang tak ada maupun kombo
    // slug+loader+MC tanpa build — bedakan supaya pesannya bisa ditindak.
    if (res.status === 404) {
      const proj = await fetch(`${API}/project/${encodeURIComponent(slug)}`, {
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(10_000),
      }).catch(() => null);
      if (!proj?.ok) throw new Error(`proyek "${slug}" tidak ada di Modrinth`);
      const gv = await versionGameVersions(slug);
      throw new Error(
        `tidak ada build ${slug} untuk${loader ? ` ${loader}` : ""}${mc ? ` / MC ${mc}` : ""}` +
          (gv.length ? ` — tersedia: ${gv.slice(0, 8).join(", ")}` : " — cek halaman proyeknya"),
      );
    }
    throw new Error(`Modrinth version ${res.status}`);
  }
  const list = (await res.json()) as Version[];
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`tidak ada versi ${slug} untuk ${loader ?? "loader apa pun"}${mc ? ` / MC ${mc}` : ""}`);
  }
  const preferred = list.find((v) => v.version_type === "release") ?? list[0];
  return preferred;
}

/** Versi MC yang benar-benar punya build untuk proyek ini (untuk pesan galat). */
async function versionGameVersions(slug: string): Promise<string[]> {
  const r = await fetch(`${API}/project/${encodeURIComponent(slug)}/version`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!r?.ok) return [];
  const list = (await r.json().catch(() => [])) as Version[];
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  for (const v of list) for (const g of v.game_versions ?? []) seen.add(g);
  return [...seen].slice(0, 12);
}

/** Unduh file utama versi ke folder tujuan; kembalikan nama file. */
export async function downloadTo(version: Version, dir: string): Promise<{ file: string; bytes: number }> {
  const file = version.files.find((f) => f.primary) ?? version.files[0];
  if (!file) throw new Error("versi tidak punya file");
  if (!/\.(jar|zip)$/i.test(file.filename)) throw new Error(`berkas bukan jar/zip: ${file.filename}`);
  if (file.size > 80 * 1024 * 1024) throw new Error("berkas > 80 MB");

  const res = await fetch(file.url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`unduh gagal ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.mkdir(dir, { recursive: true });
  const dest = path.join(dir, path.basename(file.filename));
  await fs.writeFile(dest, buf);
  return { file: path.basename(file.filename), bytes: buf.length };
}

export type InstalledFile = { name: string; bytes: number; modified: string; directory?: boolean };

export type UpdateInfo = {
  file: string;
  /** slug proyek Modrinth, kalau dikenal */
  project: string | null;
  current: string;
  latest: string;
  update: boolean;
};

type VersionFileLookup = {
  project_id: string;
  version_number: string;
};

/**
 * Cek versi terbaru tiap jar terpasang.
 *
 * Identifikasi berkas pakai sha1 → Modrinth `/version_file/{hash}`. Itu satu
 * request per berkas dan tidak menebak slug dari nama file (nama bisa di-rename
 * user). Berkas yang tak ada di Modrinth (jar lokal, fork) dilewati, bukan
 * ditandai error — bukan urusan panel menilai isi jar orang.
 */
export async function checkUpdates(dir: string, loader?: string | null, mc?: string | null): Promise<UpdateInfo[]> {
  const { createHash } = await import("node:crypto");
  const files = (await installed(dir)).filter((f) => /\.jar$/i.test(f.name));
  const out: UpdateInfo[] = [];

  // 4 sekaligus: Modrinth membatasi laju, tapi 4 aman dan tak menggantung lama.
  for (let i = 0; i < files.length; i += 4) {
    const chunk = files.slice(i, i + 4);
    const results = await Promise.all(
      chunk.map(async (f): Promise<UpdateInfo | null> => {
        try {
          const buf = await fs.readFile(path.join(dir, f.name));
          const sha1 = createHash("sha1").update(buf).digest("hex");
          const vr = await fetch(`${API}/version_file/${sha1}?algorithm=sha1`, {
            headers: { "User-Agent": UA },
            signal: AbortSignal.timeout(10_000),
          });
          if (!vr.ok) return null;
          const cur = (await vr.json()) as VersionFileLookup;
          const latest = await pickVersion(cur.project_id, loader ?? null, mc ?? null);
          const proj = await fetch(`${API}/project/${cur.project_id}`, {
            headers: { "User-Agent": UA },
            signal: AbortSignal.timeout(10_000),
          })
            .then((r) => (r.ok ? (r.json() as Promise<{ slug?: string }>) : null))
            .catch(() => null);
          return {
            file: f.name,
            project: proj?.slug ?? null,
            current: cur.version_number,
            latest: latest.version_number,
            update: latest.version_number !== cur.version_number,
          };
        } catch {
          return null;
        }
      }),
    );
    for (const r of results) if (r) out.push(r);
  }
  return out;
}

export async function installed(dir: string): Promise<InstalledFile[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: InstalledFile[] = [];
  for (const e of entries) {
    // Folder = sisa data plugin/mod yang jar-nya sudah tidak ada (mis. terhapus
    // reinstall). Ditampilkan supaya tak terlihat seperti "plugin hilang".
    if (!e.isFile() && !e.isDirectory()) continue;
    if (e.isFile() && !/\.(jar|zip)$/i.test(e.name)) continue;
    const st = await fs.stat(path.join(dir, e.name)).catch(() => null);
    out.push({
      name: e.name,
      bytes: st?.size ?? 0,
      modified: st?.mtime.toISOString() ?? "",
      ...(e.isDirectory() ? { directory: true } : {}),
    });
  }
  const isDir = (f: InstalledFile) => f.directory === true;
  return out.sort((a, b) => Number(isDir(a)) - Number(isDir(b)) || a.name.localeCompare(b.name));
}
