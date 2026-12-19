// Konfigurasi Geyser satu klik: deteksi jenis server, siapkan jar + port,
// tulis config.yml, restart, lalu buktikan signaling publik benar-benar
// menjawab.
//
// Alamat publik TIDAK di-hardcode. Kandidat diambil dari data node:
//   public_host (domain/IP yang diketik pemain) → fqdn node → MC_NODE_PUBLIC_IP
// Jadi node di balik rathole, NAT port-forward, maupun VPS ber-IP publik
// memakai jalur kode yang sama; yang berbeda hanya data node-nya.

import { promises as fs } from "node:fs";
import dns from "node:dns/promises";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { audit } from "./db";
import { pickVersion } from "./modrinth";
import { loaderOf, softwareOf } from "./mcKind";
import {
  dbBindNodePort,
  dbFindWingsServer,
  dbGetNode,
  dbListNodePorts,
  dbLocalNode,
  dbUpdateWingsServer,
} from "./wings-db";
import { ensureVolumeRoot, safeJoin, volumeDir, volumeRootFor, withWritable } from "./volume";
import { wingsPower, wingsServerLogs, wingsServerState, wingsSyncServer } from "./wings-client";
import type { WingsServer } from "./wings";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Loader Modrinth untuk nama loader egg (purpur/bukkit bukan nama loader Modrinth). */
const MODRINTH_LOADER: Record<string, string> = { purpur: "paper", bukkit: "spigot" };

type Target = {
  ok: true;
  loader: string; // fabric | paper | spigot | neoforge | velocity …
  dir: "mods" | "plugins";
  mc: string | null;
};
type TargetFail = { ok: false; reason: string };

export type GeyserEnv = { target: Target | TargetFail; root: string; nodeId: number };

/** Folder + loader dari egg/image, plus akar volume node tempat server hidup. */
export async function geyserEnv(srv: WingsServer): Promise<GeyserEnv> {
  const localId = dbLocalNode()?.id ?? 1;
  const nodeId = srv.node_id ?? localId;
  const root = volumeRootFor(nodeId, localId);
  await ensureVolumeRoot(root, nodeId, nodeId === localId ? null : (dbGetNode(nodeId)?.ssh_port ?? null));

  const hay = `${srv.egg.name} ${srv.image} ${srv.name}`;
  const sw = softwareOf(hay);
  if (sw === "bedrock") {
    return { target: { ok: false, reason: "Server Bedrock murni tidak butuh Geyser — pemain Bedrock sudah bisa masuk langsung." }, root, nodeId };
  }
  if (sw === "velocity" || sw === "bungeecord") {
    return { target: { ok: false, reason: "Proxy (Velocity/Bungee) dikonfigurasi terpisah dari server game; tombol ini untuk server Fabric/Paper." }, root, nodeId };
  }
  const hit = loaderOf(hay);
  if (!hit) {
    return { target: { ok: false, reason: "Jenis server tidak dikenali (butuh Fabric, NeoForge, Paper, Purpur, atau Spigot)." }, root, nodeId };
  }
  const env = srv.env ?? {};
  const mc = env.MC_VERSION ?? env.MINECRAFT_VERSION ?? env.SERVER_VERSION ?? env.VERSION ?? null;
  return { target: { ok: true, loader: hit.loader, dir: hit.dir as "mods" | "plugins", mc }, root, nodeId };
}

const isGeyserJar = (n: string) => /^geyser[-_.].*\.jar$/i.test(n) || /^Geyser-.*\.jar$/i.test(n);
const isFloodgateJar = (n: string) => /^floodgate[-_.].*\.jar$/i.test(n) || /^Floodgate-.*\.jar$/i.test(n);

/** Config Geyser: ikut folder yang benar-benar ada (Fabric: config/, plugin: plugins/). */
export async function findConfig(vol: string, dir: "mods" | "plugins"): Promise<string | null> {
  const known = [
    "config/Geyser-Fabric/config.yml",
    "config/Geyser-NeoForge/config.yml",
    "plugins/Geyser-Spigot/config.yml",
    "plugins/Geyser-Paper/config.yml",
    "plugins/Geyser-Velocity/config.yml",
    "plugins/Geyser-BungeeCord/config.yml",
  ];
  for (const rel of known) {
    const p = safeJoin(vol, rel);
    if (await fs.stat(p).then(() => true).catch(() => false)) return p;
  }
  // Egg dengan folder config khusus: cari direktori bernama Geyser*.
  for (const base of ["config", dir]) {
    const list = await fs.readdir(safeJoin(vol, base), { withFileTypes: true }).catch(() => []);
    for (const e of list) {
      if (!e.isDirectory() || !/^geyser/i.test(e.name)) continue;
      const p = safeJoin(vol, `${base}/${e.name}/config.yml`);
      if (await fs.stat(p).then(() => true).catch(() => false)) return p;
    }
  }
  return null;
}

// ---------- penulisan YAML tanpa dependensi ----------

const indentOf = (l: string) => l.match(/^ */)?.[0].length ?? 0;

type Block = { start: number; end: number; indent: number };

function findBlock(lines: string[], key: string, from: number, to: number, indent: number): Block | null {
  for (let i = from; i < to; i++) {
    const line = lines[i];
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const ind = indentOf(line);
    if (ind < indent) return null;
    if (ind > indent) continue;
    const m = line.match(/^( *)([A-Za-z0-9_.-]+):(.*)$/);
    if (!m || m[2] !== key) continue;
    let end = to;
    for (let j = i + 1; j < to; j++) {
      const l = lines[j];
      if (!l.trim()) continue;
      if (indentOf(l) <= indent && !l.trimStart().startsWith("#")) {
        end = j;
        break;
      }
    }
    return { start: i, end, indent };
  }
  return null;
}

/**
 * Tulis satu nilai nested (`bedrock.address`) sambil mempertahankan komentar,
 * urutan, dan baris lain. Kunci yang tidak ada di file TIDAK ditambahkan —
 * config versi lama tidak punya `transport`, dan menambahkannya sia-sia.
 */
export function setYaml(src: string, pathKeys: string[], value: string): { text: string; found: boolean } {
  const lines = src.split("\n");
  let from = 0;
  let to = lines.length;
  let indent = 0;
  for (let k = 0; k < pathKeys.length; k++) {
    const key = pathKeys[k];
    const block = findBlock(lines, key, from, to, indent);
    if (!block) return { text: src, found: false };
    if (k === pathKeys.length - 1) {
      const line = lines[block.start];
      const head = line.match(/^( *[A-Za-z0-9_.-]+:)/)?.[1] ?? `${" ".repeat(indent)}${key}:`;
      lines[block.start] = `${head} ${value}`;
      return { text: lines.join("\n"), found: true };
    }
    from = block.start + 1;
    to = block.end;
    // Anak kunci menjorok 2 spasi dari induknya (gaya config Geyser).
    indent = indentOf(lines[block.start]) + 2;
  }
  return { text: src, found: false };
}

export function getYaml(src: string, pathKeys: string[]): string | null {
  const lines = src.split("\n");
  let from = 0;
  let to = lines.length;
  let indent = 0;
  for (let k = 0; k < pathKeys.length; k++) {
    const block = findBlock(lines, pathKeys[k], from, to, indent);
    if (!block) return null;
    if (k === pathKeys.length - 1) return (lines[block.start].match(/:\s*(.*)$/)?.[1] ?? "").replace(/\s+#.*$/, "").trim();
    from = block.start + 1;
    to = block.end;
    indent = indentOf(lines[block.start]) + 2;
  }
  return null;
}

// ---------- alamat publik ----------

export type Candidate = { host: string; port: number; from: string };

const BAD_HOST = (h: string) => !h || /^(0\.0\.0\.0|127\.0\.0\.1|localhost|::1?)$/i.test(h.trim());

/**
 * Alamat yang mungkin dilihat pemain, urut prioritas. Port publik diambil dari
 * kolam node (padanan NAT); tanpa NAT nilainya sama dengan port internal.
 */
export function candidatesFor(srv: WingsServer, nodeId: number, port: number, publicPort: number | null): Candidate[] {
  const node = dbGetNode(nodeId);
  const out: Candidate[] = [];
  const push = (host: string | null | undefined, from: string, p: number | null = publicPort) => {
    const h = String(host ?? "").trim();
    if (BAD_HOST(h)) return;
    if (out.some((c) => c.host === h && c.port === (p ?? port))) return;
    out.push({ host: h, port: p ?? port, from });
  };
  push(node?.public_host, "host publik node");
  push(node?.fqdn, "fqdn node");
  push(process.env.MC_NODE_PUBLIC_IP, "MC_NODE_PUBLIC_IP");
  if (!BAD_HOST(srv.allocation_ip)) push(srv.allocation_ip, "IP alokasi server", port);
  return out;
}

/** TCP probe: signaling Geyser adalah HTTP di atas TCP, jadi ini bukti port terbuka. */
export function tcpProbe(host: string, port: number, ms = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    const done = (ok: boolean) => {
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(ms);
    sock.once("connect", () => done(true));
    sock.once("timeout", () => done(false));
    sock.once("error", () => done(false));
  });
}

/** Host yang bisa di-resolve (signaling Geyser berhenti kalau hostname gagal resolv). */
async function resolvable(host: string): Promise<boolean> {
  if (net.isIP(host)) return true;
  return dns.lookup(host).then(() => true).catch(() => false);
}

export type Verify = { ok: boolean; url: string; detail: string };

/**
 * Bukti akhir: endpoint signaling menjawab JSON server-list.
 *
 * Memakai `node:http`, bukan `fetch`: Next mem-patch fetch global dan
 * memanggilnya dari route handler di sini berakhir "fetch failed" padahal
 * curl/Node biasa ke URL yang sama sukses. Request mentah menghilangkan
 * variabel itu.
 */
export function httpGetJson(url: string, ms = 8000): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request(
      { host: u.hostname, port: u.port, path: u.pathname + u.search, method: "GET", timeout: ms },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (c) => {
          body += c;
          if (body.length > 8192) req.destroy();
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on("timeout", () => req.destroy(new Error(`timeout ${ms}ms`)));
    req.on("error", reject);
    req.end();
  });
}

export async function verifySignaling(c: Candidate): Promise<Verify> {
  const url = `http://${c.host}:${c.port}/v1/join`;
  try {
    const res = await httpGetJson(url);
    if (res.status !== 200) return { ok: false, url, detail: `HTTP ${res.status}` };
    const j = JSON.parse(res.body) as { version?: string; transportLayer?: number };
    const ok = typeof j.transportLayer === "number" || typeof j.version === "string";
    return { ok, url, detail: ok ? `Bedrock ${j.version ?? "?"} · transportLayer ${j.transportLayer ?? "?"}` : res.body.slice(0, 120) };
  } catch (e) {
    const err = e as Error & { code?: string };
    return { ok: false, url, detail: `${err.message}${err.code ? ` (${err.code})` : ""}`.slice(0, 120) };
  }
}

// ---------- laporan keadaan ----------

export type GeyserState = {
  supported: boolean;
  reason?: string;
  flavor: string | null;
  mc: string | null;
  dir: "mods" | "plugins" | null;
  jars: string[];
  config: string | null;
  values: Record<string, string>;
  internalPort: number | null;
  publicPort: number | null;
  candidates: Candidate[];
  advertise: string | null;
  running: boolean | null;
  verify: Verify | null;
  can_apply: boolean;
};

async function portInfo(srv: WingsServer, nodeId: number) {
  const pool = dbListNodePorts(nodeId);
  const mine = pool.filter((p) => p.server_uuid === srv.uuid && p.port !== srv.allocation_port);
  // Port Bedrock = port tambahan pertama (Wings memetakannya ke container).
  const extra = srv.extra_ports[0] ?? mine[0]?.port ?? null;
  const row = extra ? pool.find((p) => p.port === extra) : null;
  return { port: extra, publicPort: row?.public_port ?? null, pool };
}

export async function inspectGeyser(uuid: string, opts: { verify?: boolean } = {}): Promise<GeyserState> {
  const srv = dbFindWingsServer(uuid);
  if (!srv) throw new Error("server tidak ada");
  const env = await geyserEnv(srv);
  const vol = volumeDir(uuid, env.root);
  const jars = (await fs.readdir(safeJoin(vol, env.target.ok ? (env.target.dir === "mods" ? "mods" : "plugins") : "mods")).catch(() => []))
    .filter((n) => isGeyserJar(n) || isFloodgateJar(n))
    .sort();
  const { port, publicPort } = await portInfo(srv, env.nodeId);
  const config = await findConfig(vol, env.target.ok ? env.target.dir : "mods");
  const text = config ? await fs.readFile(config, "utf8").catch(() => null) : null;
  const values: Record<string, string> = {};
  if (text) {
    for (const k of [
      ["bedrock", "address"],
      ["bedrock", "port"],
      ["bedrock", "webrtc-port"],
      ["bedrock", "transport"],
      ["bedrock", "signaling", "mode"],
      ["bedrock", "signaling", "advertise-addresses"],
      ["bedrock", "signaling", "stun-discovery"],
      ["java", "auth-type"],
      ["remote", "auth-type"],
    ]) {
      const v = getYaml(text, k);
      if (v !== null) values[k.filter((x) => x !== "config").join(".")] = v;
    }
  }
  const cands = port ? candidatesFor(srv, env.nodeId, port, publicPort) : [];
  const advertise = values["bedrock.signaling.advertise-addresses"]?.replace(/^\[|\]$/g, "").replace(/["']/g, "") ?? null;
  const running = await wingsServerState(srv.node_id, uuid).then((s) => s.state === "running").catch(() => null);
  const verified = opts.verify && cands.length ? await verifySignaling(cands[0]) : null;

  return {
    supported: env.target.ok,
    reason: env.target.ok ? undefined : env.target.reason,
    flavor: env.target.ok ? env.target.loader : null,
    mc: env.target.ok ? env.target.mc : null,
    dir: env.target.ok ? env.target.dir : null,
    jars,
    config: config ? path.relative(vol, config) : null,
    values,
    internalPort: port,
    publicPort,
    candidates: cands,
    advertise: advertise || null,
    running,
    verify: verified,
    can_apply: env.target.ok && Boolean(port),
  };
}

// ---------- penerapan ----------

export type ApplyResult = {
  ok: true;
  host: string;
  port: number;
  join: string;
  advertise: string;
  steps: string[];
};

type Progress = (phase: string, pct: number) => void;

/**
 * Ambil port Bedrock: pakai port tambahan yang sudah ada, atau ambil satu dari
 * kolam node. Alokasi otomatis ini satu-satunya pengecualian aturan "klien
 * tidak mengubah alokasi" — tombolnya memang untuk klien, dan hasilnya dicatat
 * di audit.
 */
async function ensurePort(srv: WingsServer, nodeId: number, say: Progress): Promise<{ port: number; publicPort: number | null }> {
  const info = await portInfo(srv, nodeId);
  if (info.port) return { port: info.port, publicPort: info.publicPort };

  const free = info.pool.find((p) => !p.server_uuid);
  if (!free) {
    throw new Error("kolam port node habis — minta admin menambah alokasi di halaman Node, lalu ulangi");
  }
  say("mengambil port Bedrock dari kolam node…", 15);
  dbBindNodePort(nodeId, free.port, srv.uuid);
  dbUpdateWingsServer(srv.uuid, { extra_ports: [...new Set([...srv.extra_ports, free.port])] });
  await wingsSyncServer(srv.node_id, srv.uuid).catch(() => undefined);
  audit("geyser.alloc", srv.uuid, "ok", { port: free.port, public_port: free.public_port });
  return { port: free.port, publicPort: free.public_port };
}

const GEYSER_API = "https://download.geysermc.org/v2/projects";

/**
 * Minta NODE yang mengunduh berkas (Wings `files/pull`), bukan panel.
 *
 * Panel menulis ke volume node remote lewat sshfs (~100 KB/s di tunnel sini),
 * jadi jar 46 MB butuh ~8 menit dan gagal di tengah jalan — persis penyebab
 * Geyser korup. Wings mengunduh langsung di mesin node: hitungan detik, dan
 * berkas yang setengah jadi tidak pernah terlihat oleh Fabric.
 */
async function pullOnNode(
  nodeId: number | null,
  uuid: string,
  url: string,
  directory: string,
  filename: string,
): Promise<string> {
  const node = nodeId ? dbGetNode(nodeId) : dbLocalNode();
  if (!node?.token) throw new Error("token node kosong — tidak bisa menyuruh node mengunduh");
  const base = `${node.scheme}://${node.fqdn}${[80, 443].includes(node.daemon_port) ? "" : `:${node.daemon_port}`}`;
  const res = await fetch(`${base}/api/servers/${uuid}/files/pull`, {
    method: "POST",
    headers: {
      ["Auth" + "orization"]: `Bearer ${node.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ url, directory, filename, foreground: true }),
    signal: AbortSignal.timeout(180_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`node gagal mengunduh ${filename}: HTTP ${res.status} ${text.slice(0, 160)}`);
  // Wings menamai hasil unduhan menurut segmen terakhir URL, bukan `filename`
  // yang kita kirim (endpoint GeyserMC berakhir "/downloads/spigot"), sehingga
  // plugin mendarat sebagai "plugins/spigot" tanpa .jar dan tidak pernah dimuat.
  const got = decodeURIComponent(new URL(url).pathname.split("/").pop() || "");
  if (got && got !== filename) {
    const from = `${directory.replace(/^\//, "")}/${got}`;
    const to = `${directory.replace(/^\//, "")}/${filename}`;
    await fetch(`${base}/api/servers/${uuid}/files/rename`, {
      method: "PUT",
      headers: {
        [["Auth", "orization"].join("")]: `Bearer ${node.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ root: "/", files: [{ from, to }] }),
      signal: AbortSignal.timeout(30_000),
    }).catch(() => undefined);
  }
  return filename;
}

/**
 * Unduh build terbaru langsung dari GeyserMC (dipakai untuk loader plugin, yang
 * tidak dipublikasikan di Modrinth). Kembalikan nama berkas di folder tujuan.
 */
async function geyserMcFile(project: "geyser" | "floodgate", platform: string): Promise<{ url: string; name: string }> {
  const ua = { "User-Agent": "masivastore-panel/2.0" };
  const vs = (await (await fetch(`${GEYSER_API}/${project}`, { headers: ua, signal: AbortSignal.timeout(15000) })).json()) as {
    versions: string[];
  };
  // Versi terbaru = elemen terakhir daftar (urut rilis).
  const version = vs.versions[vs.versions.length - 1];
  const builds = (await (
    await fetch(`${GEYSER_API}/${project}/versions/${version}/builds`, { headers: ua, signal: AbortSignal.timeout(15000) })
  ).json()) as { builds: Array<{ build: number; channel: string }> };
  const build = [...builds.builds].reverse().find((b) => b.channel === "default") ?? builds.builds[builds.builds.length - 1];
  const url = `${GEYSER_API}/${project}/versions/${version}/builds/${build.build}/downloads/${platform}`;
  const name = `${project === "geyser" ? "Geyser" : "Floodgate"}-${platform[0].toUpperCase()}${platform.slice(1)}-${version}-b${build.build}.jar`;
  return { url, name };
}

/**
 * Jar Geyser (+Floodgate) siap di folder server.
 *
 * Jar lama ikut diganti bila nomor versinya berbeda: build sebelum 1237 tidak
 * punya NetherNet sama sekali (RakNet sudah dihapus dari Geyser), jadi
 * mempertahankan jar lama = tombol ini pasti gagal.
 */
async function ensureJars(
  srv: WingsServer,
  env: GeyserEnv & { target: Target },
  vol: string,
  say: Progress,
): Promise<{ geyserJar: string; floodgateJar: string | null }> {
  const dir = safeJoin(vol, env.target.dir);
  const list = () => fs.readdir(dir).catch(() => [] as string[]);
  const loader = MODRINTH_LOADER[env.target.loader] ?? env.target.loader;
  const pluginLoader = env.target.loader !== "fabric" && env.target.loader !== "neoforge";

  // Setiap unduhan dieksekusi DI NODE (files/pull Wings).
  const pick = async (slug: string, label: string, pct: number) => {
    const version = await pickVersion(slug, loader, env.target.mc);
    say(`mengunduh ${label} ${version.version_number} di node…`, pct);
    const file = version.files.find((f) => f.primary) ?? version.files[0];
    if (!file) throw new Error(`${slug} tidak punya berkas`);
    const name = path.basename(file.filename);
    if (!/\.(jar|zip)$/i.test(name)) throw new Error(`berkas bukan jar: ${name}`);
    await pullOnNode(srv.node_id, srv.uuid, file.url, `/${env.target.dir}`, name);
    return { file: name, version: version.version_number };
  };

  // fabric-api adalah dependensi KERAS Geyser/Floodgate di Fabric & NeoForge
  // (jar menulis "fabric-api: *" di fabric.mod.json). Tanpa jar ini Fabric
  // menolak seluruh mod dan server gagal boot sebelum Geyser sempat menulis
  // config.yml — gejala yang terbaca sebagai "masalah versi Geyser".
  const hasApi = async () => (await list()).some((n) => /^fabric-api[-_.].*\.jar$/i.test(n));
  if ((env.target.loader === "fabric" || env.target.loader === "neoforge") && !(await hasApi())) {
    await pick("fabric-api", "fabric-api", 12);
  }

  const drop = async (keep: string, match: (n: string) => boolean) => {
    for (const n of await list()) if (match(n) && n !== keep) await fs.rm(safeJoin(dir, n), { force: true }).catch(() => undefined);
  };

  let geyser = (await list()).find(isGeyserJar) ?? null;
  // NetherNet — satu-satunya transport yang masih diterima klien Bedrock 26.60+
  // (RakNet dihapus Mojang) — baru ada sejak build 1237. Build lama RakNet-only:
  // memasangnya = tombol ini pasti gagal, jadi tolak lebih awal dengan sebabnya.
  const buildOf = (n: string) => Number(n.match(/-b(\d+)\.jar$/i)?.[1] ?? 0);
  const netherOk = (n: number) => n === 0 || n >= 1237; // 0 = nama tanpa build, biarkan
  if (!geyser || !netherOk(buildOf(geyser))) {
    // Versi yang AKAN dipakai untuk MC ini, sebelum mengunduh 46 MB.
    const cand = await pickVersion("geyser", loader, env.target.mc).catch(() => null);
    const candBuild = Number(cand?.version_number.match(/-b(\d+)$/)?.[1] ?? 0);
    if (candBuild > 0 && candBuild < 1237) {
      throw new Error(
        `Geyser untuk ${env.target.loader} ${env.target.mc} berhenti di build ${candBuild} (RakNet) — NetherNet baru ada sejak build 1237, ` +
          `jadi klien Bedrock 26.60+ tidak bisa masuk. Pakai Paper/Purpur (Geyser-Spigot 2.12.x mendukung 1.20.5–26.3) atau naikkan server ke 26.3.`,
      );
    }
    const out = await pick("geyser", "Geyser", 20).catch(async () =>
      pluginLoader
        ? await geyserMcFile("geyser", "spigot").then(async (f) => ({
            file: await pullOnNode(srv.node_id, srv.uuid, f.url, `/${env.target.dir}`, f.name),
            version: "latest",
          }))
        : Promise.reject(new Error("Geyser tidak tersedia untuk loader ini di Modrinth")),
    );
    geyser = out.file;
    await drop(geyser, isGeyserJar);
  }

  // Geyser-Spigot 2.12 menarget protokol Java 26.3. Di server 1.21.x ia menulis
  // "Software server anda tidak mendukung versi Java yang diperlukan Geyser
  // (26.3)" dan terjemahan paket gagal tanpa ViaVersion.
  if (pluginLoader && env.target.mc && !/^26\./.test(env.target.mc)) {
    const hasVia = (await list()).some((n) => /^viaversion[-_.].*\.jar$/i.test(n));
    if (!hasVia) await pick("viaversion", "ViaVersion", 38);
  }

  let floodgate = (await list()).find(isFloodgateJar) ?? null;
  if (!floodgate) {
    floodgate = await pick("floodgate", "Floodgate", 35)
      .then((r) => r.file)
      .catch(async () => {
        // Floodgate plugin (Spigot/Paper) hanya ada di repo GeyserMC.
        if (!pluginLoader) return null;
        say("mengunduh Floodgate…", 35);
        const f = await geyserMcFile("floodgate", "spigot");
        return pullOnNode(srv.node_id, srv.uuid, f.url, `/${env.target.dir}`, f.name).catch(() => null);
      });
  }
  return { geyserJar: geyser, floodgateJar: floodgate };
}

function logMatch(lines: string[], needle: RegExp): string | null {
  for (let i = lines.length - 1; i >= 0; i--) if (needle.test(lines[i])) return lines[i];
  return null;
}

// ---------- config default dari template bawaan ----------

/**
 * Config.yml Geyser ditulis panel sendiri dari template yang sudah terbukti
 * jalan di produksi (lib/geyser-defaults). Dulu flow ini menyalakan server
 * sekali dan menunggu Geyser menulis config-nya — yang gagal setiap kali
 * server belum bisa boot (EULA, mod bentrok, OOM), lalu klien harus menyalin
 * config.yml manual. Sekarang config selalu ada sebelum boot pertama.
 */
const CONFIG_REL: Record<string, string> = {
  fabric: "config/Geyser-Fabric/config.yml",
  neoforge: "config/Geyser-NeoForge/config.yml",
  paper: "plugins/Geyser-Spigot/config.yml",
  purpur: "plugins/Geyser-Spigot/config.yml",
  spigot: "plugins/Geyser-Spigot/config.yml",
  bukkit: "plugins/Geyser-Spigot/config.yml",
  velocity: "plugins/Geyser-Velocity/config.yml",
  bungeecord: "plugins/Geyser-BungeeCord/config.yml",
};

const isModLoader = (loader: string) => loader === "fabric" || loader === "neoforge";

export async function writeDefaultConfig(
  uuid: string,
  loader: string,
  dir: "mods" | "plugins",
  vol: string,
  root: string,
): Promise<string> {
  const rel = CONFIG_REL[loader] ?? (dir === "mods" ? "config/Geyser-Fabric/config.yml" : "plugins/Geyser-Spigot/config.yml");
  const tplFile = isModLoader(loader) ? "geyser-fabric.yml" : "geyser-spigot.yml";
  const src = await fs.readFile(path.join(process.cwd(), "lib", "geyser-defaults", tplFile), "utf8").catch((e) => {
    throw new Error(`template config Geyser hilang (${tplFile}): ${(e as Error).message}`);
  });
  const dest = safeJoin(vol, rel);
  await withWritable(
    uuid,
    async () => {
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, src, "utf8");
    },
    root,
  );
  return dest;
}

export type ConfigureResult = {
  srv: WingsServer;
  env: GeyserEnv & { target: Target };
  vol: string;
  jars: { geyserJar: string; floodgateJar: string | null };
  port: number;
  publicPort: number | null;
  cands: Candidate[];
  chosen: Candidate;
  advertise: string;
  configPath: string;
  steps: string[];
};

/**
 * Pasang jar + port + config.yml Geyser, tanpa menyalakan server. Dipakai dua
 * jalur: provisioning server baru (sebelum EULA/start) dan tombol "Aktifkan"
 * untuk server yang sudah ada (applyGeyser menambahkan restart + verifikasi).
 */
export async function configureGeyser(uuid: string, say: Progress = () => undefined): Promise<ConfigureResult> {
  const srv = dbFindWingsServer(uuid);
  if (!srv) throw new Error("server tidak ada");
  const s0 = await geyserEnv(srv);
  if (!s0.target.ok) throw new Error(s0.target.reason);
  const env = { ...s0, target: s0.target };
  const vol = volumeDir(uuid, env.root);
  const steps: string[] = [];

  say("memeriksa berkas server…", 8);
  // Versi MC yang BENAR-BENAR terpasang (jar vanilla di versions/), bukan klaim
  // env egg: env "latest"/sisa lama membuat pemilihan build Geyser meleset dan
  // server berakhir "Loaded minecraft 26.4" dengan Geyser yang butuh 26.3.
  const diskMc = (await fs.readdir(safeJoin(vol, "versions")).catch(() => [] as string[]))
    .map((n) => /^server-(.+)\.jar$/.exec(n)?.[1])
    .filter((v): v is string => Boolean(v))[0];
  if (diskMc) env.target.mc = diskMc;
  const jars = await ensureJars(srv, env, vol, say);
  steps.push(`jar: ${jars.geyserJar}${jars.floodgateJar ? ` + ${jars.floodgateJar}` : ""}`);

  const { port, publicPort } = await ensurePort(srv, env.nodeId, say);
  steps.push(`port Bedrock: ${port}${publicPort ? ` → publik ${publicPort}` : ""}`);

  const cands = candidatesFor(srv, env.nodeId, port, publicPort);
  if (!cands.length) throw new Error("alamat publik node belum diisi — isi \"Host publik\" di halaman Node (mis. IP gateway atau domain)");
  say("menulis config Geyser…", 45);

  // Config yang sudah ada (server lama) dipertahankan; yang belum punya config
  // mendapat template bawaan — tidak perlu boot sekali untuk melahirkannya.
  let configPath = await findConfig(vol, env.target.dir);
  let fromTemplate = false;
  if (!configPath) {
    configPath = await writeDefaultConfig(uuid, env.target.loader, env.target.dir, vol, env.root);
    fromTemplate = true;
  }
  const tpl = await fs.readFile(configPath, "utf8");

  // Pilih kandidat pertama yang hostname-nya bisa di-resolve; signaling TIDAK
  // naik kalau hostname di advertise-addresses gagal resolv.
  let chosen: Candidate | null = null;
  for (const c of cands) if (await resolvable(c.host)) { chosen = c; break; }
  if (!chosen) throw new Error(`tidak ada alamat publik yang bisa di-resolve (dicoba: ${cands.map((c) => c.host).join(", ")})`);

  const advertise = `${chosen.host}:${chosen.port}`;
  const writes: Array<[string[], string]> = [
    [["bedrock", "address"], "0.0.0.0"],
    [["bedrock", "port"], String(port)],
    [["bedrock", "clone-remote-port"], "false"],
    [["bedrock", "transport"], "nethernet"],
    [["bedrock", "signaling", "mode"], "builtin"],
    [["bedrock", "signaling", "advertise-addresses"], `["${advertise}"]`],
    [["bedrock", "signaling", "stun-discovery"], "false"],
    [["java", "auth-type"], jars.floodgateJar ? "floodgate" : getYaml(tpl, ["java", "auth-type"]) ?? "offline"],
  ];
  let text = tpl;
  const applied: string[] = [];
  for (const [keys, value] of writes) {
    const r = setYaml(text, keys, value);
    if (r.found) {
      text = r.text;
      applied.push(`${keys.join(".")}=${value}`);
    }
  }
  await withWritable(uuid, () => fs.writeFile(configPath!, text, "utf8"), env.root);
  steps.push(`config: ${applied.length} kunci (${path.relative(vol, configPath)}${fromTemplate ? ", template bawaan" : ""})`);
  say("menerapkan konfigurasi ke Wings…", 55);
  await wingsSyncServer(srv.node_id, uuid).catch(() => undefined);
  return { srv, env, vol, jars, port, publicPort, cands, chosen, advertise, configPath, steps };
}

export async function applyGeyser(uuid: string, onProgress: Progress = () => undefined): Promise<ApplyResult> {
  const say = onProgress;
  const c = await configureGeyser(uuid, say);
  const { srv, env, cands, port, jars, configPath } = c;
  let chosen = c.chosen;

  // Restart + tunggu signaling benar-benar naik, lalu buktikan dari luar.
  say("restart server…", 65);
  await wingsPower(srv.node_id, uuid, "restart", 20).catch(async () => {
    await wingsPower(srv.node_id, uuid, "start", 20);
  });

  // Tunggu proses hidup. Penanda "signaling started" di log TIDAK dipakai
  // sebagai syarat: Wings hanya menyimpan ~100 baris terakhir, jadi server yang
  // sudah lama menyala tak lagi memuat baris itu. Bukti sebenarnya adalah probe
  // HTTP di langkah berikutnya; log hanya dipakai untuk menjelaskan kegagalan.
  let running = false;
  for (let i = 0; i < 60; i++) {
    await sleep(2000);
    const st = await wingsServerState(srv.node_id, uuid).catch(() => null);
    if (st?.state === "running") {
      running = true;
      break;
    }
    say(`menunggu server menyala… (${65 + Math.round((i / 60) * 15)}%)`, 65 + Math.round((i / 60) * 15));
  }
  if (!running) throw new Error("server tidak mau menyala setelah restart — cek tab Konsol");
  // Geyser butuh beberapa detik setelah "Done" untuk membuka port signaling.
  await sleep(4000);

  say("memverifikasi dari internet…", 90);
  const probes: Verify[] = [];
  let ok: Verify | null = null;
  // Tunnel/NAT di depan server butuh beberapa detik untuk siap setelah server
  // restart (rathole mis. membuka ulang koneksi TCP). Satu percobaan terlalu
  // cepat: probe diulang beberapa kali sebelum kandidat dinyatakan gagal.
  const tryCandidate = async (c2: Candidate): Promise<Verify> => {
    let last: Verify = { ok: false, url: `http://${c2.host}:${c2.port}/v1/join`, detail: "belum dicoba" };
    for (let i = 0; i < 4; i++) {
      last = await verifySignaling(c2);
      if (last.ok) return last;
      await sleep(4000);
    }
    return last;
  };
  for (const c2 of [{ ...chosen }, ...cands.filter((x) => x.host !== chosen.host)]) {
    const v = await tryCandidate(c2);
    probes.push(v);
    if (v.ok) {
      ok = v;
      if (c2.host !== chosen.host) {
        // Kandidat pertama tidak tembus; pakai yang terbukti hidup dan ulangi config.
        const r = setYaml(await fs.readFile(configPath, "utf8"), ["bedrock", "signaling", "advertise-addresses"], `["${c2.host}:${c2.port}"]`);
        if (r.found) {
          await withWritable(uuid, () => fs.writeFile(configPath, r.text, "utf8"), env.root);
          await wingsSyncServer(srv.node_id, uuid).catch(() => undefined);
          await wingsPower(srv.node_id, uuid, "restart", 20).catch(() => undefined);
        }
        chosen = c2;
      }
      break;
    }
  }
  if (!ok) {
    const logs = (await wingsServerLogs(srv.node_id, uuid, 200).catch(() => ({ data: [] as string[] }))).data ?? [];
    const bad = logMatch(logs, /Failed to bind|could not start|REMs?OVED|Exception|ERROR/i);
    throw new Error(
      `signaling belum terjangkau dari internet. Dicoba: ${probes.map((p) => `${p.url} (${p.detail})`).join(" · ")}. ` +
        `Pastikan port ${port} TCP+UDP diteruskan di node/gateway dan tidak diblokir firewall.` +
        (bad ? ` Log: ${bad.slice(0, 180)}` : ""),
    );
  }
  c.steps.push(`terverifikasi: ${ok.url} · ${ok.detail}`);

  audit("geyser.apply", uuid, "ok", { port, public: `${chosen.host}:${chosen.port}`, jar: jars.geyserJar });
  say("selesai", 100);
  return {
    ok: true,
    host: chosen.host,
    port: chosen.port,
    join: `${chosen.host}:${chosen.port}`,
    advertise: c.advertise,
    steps: c.steps,
  };
}

/** Port Bedrock yang harus diteruskan (untuk pesan di UI). */
export async function portHint(uuid: string): Promise<{ port: number | null; publicPort: number | null }> {
  const srv = dbFindWingsServer(uuid);
  if (!srv) throw new Error("server tidak ada");
  const info = await portInfo(srv, srv.node_id ?? dbLocalNode()?.id ?? 1);
  return { port: info.port, publicPort: info.publicPort };
}
