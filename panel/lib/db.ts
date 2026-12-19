// Satu-satunya penulis state panel: SQLite lewat `node:sqlite` (bawaan Node ≥ 22).
//
// Kenapa bukan JSON lagi: manager.py lama menulis servers.json tanpa lock, jadi dua
// permintaan bersamaan bisa saling menimpa (lost update). SQLite memberi transaksi
// gratis, dan sekaligus menyediakan tabel `jobs` (progres provisioning) dan `audit`
// (jejak aksi destruktif) yang sebelumnya tidak ada sama sekali.
//
// Tanpa dependensi native: penting karena panel ini jalan di LXC kecil.

import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { HostRecord, ServerRecord } from "./types";

const DATA_DIR = process.env.MC_DATA_DIR ?? path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "mc-dash.db");
/** Sumber seed sekali jalan: registry milik panel Python lama. */
const LEGACY_DIR = process.env.MC_LEGACY_DIR ?? path.join(process.cwd(), "..", "mc-dash");

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS hosts (
  ip         TEXT PRIMARY KEY,
  url        TEXT NOT NULL,
  token      TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS servers (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  url        TEXT NOT NULL,
  host       TEXT NOT NULL,
  token      TEXT NOT NULL,
  tags       TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL,
  target     TEXT,
  phase      TEXT,
  pct        REAL NOT NULL DEFAULT 0,
  status     TEXT NOT NULL DEFAULT 'running',
  error      TEXT,
  detail     TEXT,
  started_at TEXT NOT NULL,
  ended_at   TEXT
);

CREATE TABLE IF NOT EXISTS audit (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  ts     TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  result TEXT,
  detail TEXT
);

-- Identitas: 'owner' melihat semua; 'member' hanya server yang di-grant.
CREATE TABLE IF NOT EXISTS users (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  username   TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  pass_hash  TEXT NOT NULL,
  role       TEXT NOT NULL DEFAULT 'member',
  created_at TEXT NOT NULL
);

-- Akses per server untuk teman: 'operator' (console/daya/berkas) | 'viewer'.
CREATE TABLE IF NOT EXISTS grants (
  user_id   INTEGER NOT NULL,
  server_id TEXT NOT NULL,
  role      TEXT NOT NULL DEFAULT 'viewer',
  PRIMARY KEY (user_id, server_id)
);

-- Saldo klien. Semua perubahan wajib lewat helper dbAddBalance/dbDeductBalance
-- supaya tercatat di balance_ledger (audit uang, bukan sekadar angka).
CREATE TABLE IF NOT EXISTS balance_ledger (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL,
  delta         INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  ref           TEXT,
  created_at    TEXT NOT NULL
);

-- Permintaan isi saldo: pending → approved | rejected (diverifikasi admin).
CREATE TABLE IF NOT EXISTS topups (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  amount     INTEGER NOT NULL,
  note       TEXT,
  status     TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by INTEGER
);

-- Pesanan sewa: pending → provisioning → active | failed, atau rejected.
-- Ditulis klien, disetujui owner, lalu provisioning mengisi server_id.
CREATE TABLE IF NOT EXISTS orders (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL,
  plan        TEXT NOT NULL,
  server_name TEXT NOT NULL,
  loader      TEXT NOT NULL DEFAULT 'fabric',
  mc_version  TEXT NOT NULL,
  geyser      INTEGER NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'pending',
  note        TEXT,
  job_id      INTEGER,
  server_id   TEXT,
  error       TEXT,
  created_at  TEXT NOT NULL,
  decided_at  TEXT,
  decided_by INTEGER
);

-- Port yang sudah dipakai per node. Diisi provisioning (satu baris per server),
-- supaya alokasi port berikutnya tidak menabrak yang sudah ada. node_port di node
-- menampung domain + rentang port default yang dipakai wizard.
CREATE TABLE IF NOT EXISTS node_ports (
  host    TEXT NOT NULL,
  port    INTEGER NOT NULL,
  public_port INTEGER,
  in_use  INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (host, port)
);

-- Sesi aktif: token mentah TIDAK disimpan, hanya sha256-nya. Ini yang membuat
-- "akhiri semua sesi" dan pencabutan akun benar-benar bekerja.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL,
  ua         TEXT,
  ip         TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- Jadwal berkala per server: backup / start / stop / restart.
-- Menjalankan perintah console bebas sengaja TIDAK didukung — satu baris SQL
-- yang salah tidak boleh bisa menghapus volume.
-- next_run disimpan sebagai epoch ms supaya pembandingan tidak bergantung TZ.
CREATE TABLE IF NOT EXISTS schedules (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  server_id  TEXT NOT NULL,
  action     TEXT NOT NULL,
  every_min  INTEGER NOT NULL,
  enabled    INTEGER NOT NULL DEFAULT 1,
  last_run   INTEGER,
  next_run   INTEGER NOT NULL,
  last_error TEXT,
  created_at TEXT NOT NULL
);
`;

type Db = DatabaseSync;

// Dev/HMR me-reload modul; koneksi harus tetap satu.
const globalRef = globalThis as unknown as { __mcDashDb?: Db };

function readLegacyJson<T>(file: string, fallback: T): T {
  try {
    const full = path.join(/*turbopackIgnore: true*/ LEGACY_DIR, file);
    return JSON.parse(readFileSync(full, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/** Seed dari servers.json / hosts.json panel lama — hanya kalau tabel masih kosong. */
function seedFromLegacy(db: Db) {
  const count = (db.prepare("SELECT COUNT(*) AS n FROM servers").get() as { n: number }).n;
  if (count > 0) return;

  const legacyServers = readLegacyJson<ServerRecord[]>("servers.json", []);
  const legacyHosts = readLegacyJson<HostRecord[]>("hosts.json", []);
  if (legacyServers.length === 0 && legacyHosts.length === 0) return;

  const now = new Date().toISOString();
  const insertServer = db.prepare(
    "INSERT OR IGNORE INTO servers (id, name, url, host, token, tags, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const insertHost = db.prepare("INSERT OR IGNORE INTO hosts (ip, url, token, created_at) VALUES (?, ?, ?, ?)");

  db.exec("BEGIN");
  try {
    for (const srv of legacyServers) {
      insertServer.run(
        srv.id,
        srv.name ?? srv.url,
        srv.url,
        srv.host ?? "",
        srv.token ?? "",
        JSON.stringify(srv.tags ?? []),
        now,
      );
    }
    for (const host of legacyHosts) {
      insertHost.run(host.host, host.url, host.token ?? "", now);
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

/** Migrasi ringan: ALTER TABLE tidak idempoten, jadi dicek dulu per kolom. */
function migrate(db: Db) {
  // Email opsional untuk login (Supabase/Google nanti memetakan lewat email).
  const userCols = (db.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>).map((c) => c.name);
  if (!userCols.includes("email")) {
    db.exec("ALTER TABLE users ADD COLUMN email TEXT");
  }
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users(email) WHERE email IS NOT NULL");
  if (!userCols.includes("supabase_id")) {
    db.exec("ALTER TABLE users ADD COLUMN supabase_id TEXT");
  }
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_supabase_idx ON users(supabase_id) WHERE supabase_id IS NOT NULL");

  const cols = (db.prepare("PRAGMA table_info(servers)").all() as Array<{ name: string }>).map((c) => c.name);
  // owner_id: NULL = server lama milik operator (belum dijual ke siapa pun).
  if (!cols.includes("owner_id")) db.exec("ALTER TABLE servers ADD COLUMN owner_id INTEGER");
  // Saldo klien (Rupiah). 0 = belum pernah isi.
  if (!userCols.includes("balance")) db.exec("ALTER TABLE users ADD COLUMN balance INTEGER NOT NULL DEFAULT 0");
  // install_job: job provisioning yang sedang memasang server ini. NULL = sudah selesai
  // / server terdaftar manual. Dipakai /api/servers untuk menampilkan status "installing".
  if (!cols.includes("install_job")) db.exec("ALTER TABLE servers ADD COLUMN install_job INTEGER");
  // domain: alamat khusus server (mis. play.domainmu.my.id). NULL/kosong = pemain
  // memakai host:port. Port tetap di server.properties — domain hanya label DNS.
  if (!cols.includes("domain")) db.exec("ALTER TABLE servers ADD COLUMN domain TEXT");
  // port/public_port: alokasi node yang benar-benar dipakai server ini. Tanpa
  // kolom ini port yang dipakai agent tidak pernah tercatat, sehingga alokasi
  // node tidak bisa dibebaskan saat server dihapus dan alamat publik salah.
  if (!cols.includes("port")) db.exec("ALTER TABLE servers ADD COLUMN port INTEGER");
  if (!cols.includes("public_port")) db.exec("ALTER TABLE servers ADD COLUMN public_port INTEGER");

  // Node: domain dasar + daftar port yang ditawarkan wizard (ala Pterodactyl).
  const hostCols = (db.prepare("PRAGMA table_info(hosts)").all() as Array<{ name: string }>).map((c) => c.name);
  if (!hostCols.includes("domain")) db.exec("ALTER TABLE hosts ADD COLUMN domain TEXT");
  if (!hostCols.includes("ports")) db.exec("ALTER TABLE hosts ADD COLUMN ports TEXT NOT NULL DEFAULT '[]'");
  // Pasangan port listen→publik (NAT). Kosong = listen=publik.
  if (!hostCols.includes("port_pairs")) db.exec("ALTER TABLE hosts ADD COLUMN port_pairs TEXT NOT NULL DEFAULT '[]'");
  // orders.geyser: pesanan dengan Bedrock/HP (Geyser + Floodgate) menyala.
  const ordCols = (db.prepare("PRAGMA table_info(orders)").all() as Array<{ name: string }>).map((c) => c.name);
  if (ordCols.length && !ordCols.includes("geyser")) db.exec("ALTER TABLE orders ADD COLUMN geyser INTEGER NOT NULL DEFAULT 0");
  const npCols = (db.prepare("PRAGMA table_info(node_ports)").all() as Array<{ name: string }>).map((c) => c.name);
  if (!npCols.includes("public_port")) db.exec("ALTER TABLE node_ports ADD COLUMN public_port INTEGER");
}

function open(): Db {
  mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec(SCHEMA);
  migrate(db);
  seedFromLegacy(db);
  return db;
}

export function getDb(): Db {
  if (!globalRef.__mcDashDb) globalRef.__mcDashDb = open();
  return globalRef.__mcDashDb;
}

export function dbInfo() {
  return { path: DB_PATH, exists: existsSync(DB_PATH), legacyDir: LEGACY_DIR };
}

// ---------- servers ----------

type ServerRowDb = {
  id: string;
  name: string;
  url: string;
  host: string;
  token: string;
  tags: string;
  created_at: string;
  install_job: number | null;
  domain: string | null;
  port: number | null;
  public_port: number | null;
};

/** Domain dasar node (hosts.domain) untuk satu IP; "" bila node belum punya. */
function nodeDomainOf(host: string): string {
  const row = getDb().prepare("SELECT domain FROM hosts WHERE ip = ?").get(host) as { domain: string | null } | undefined;
  return (row?.domain ?? "").trim();
}

function toServer(row: ServerRowDb, fallbackDomain = ""): ServerRecord {
  let tags: string[] = [];
  try {
    tags = JSON.parse(row.tags) as string[];
  } catch {
    tags = [];
  }
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    host: row.host,
    token: row.token,
    tags,
    install_job: row.install_job ?? null,
    // Domain server kosong = ikut domain node-nya. Node yang punya domain
    // (mis. play.masivastore.my.id) jadi alamat semua server di mesin itu,
    // dibedakan per port publik. Tanpa fallback ini server baru tampil sebagai
    // IP:port walau node sudah punya domain.
    domain: (row.domain ?? "").trim() || fallbackDomain,
    port: row.port ?? undefined,
    public_port: row.public_port ?? undefined,
  };
}

export function dbListServers(): ServerRecord[] {
  const rows = getDb().prepare("SELECT * FROM servers ORDER BY created_at ASC, id ASC").all() as ServerRowDb[];
  const domains = new Map<string, string>();
  for (const h of getDb().prepare("SELECT ip, domain FROM hosts").all() as Array<{ ip: string; domain: string | null }>) {
    domains.set(h.ip, (h.domain ?? "").trim());
  }
  return rows.map((r) => toServer(r, domains.get(r.host) ?? ""));
}

export function dbFindServer(id: string): ServerRecord | null {
  const row = getDb().prepare("SELECT * FROM servers WHERE id = ?").get(id) as ServerRowDb | undefined;
  return row ? toServer(row, nodeDomainOf(row.host)) : null;
}

export function dbInsertServer(srv: ServerRecord): void {
  getDb()
    .prepare(
      "INSERT INTO servers (id, name, url, host, token, tags, created_at, install_job, domain, port, public_port) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      srv.id,
      srv.name,
      srv.url,
      srv.host,
      srv.token,
      JSON.stringify(srv.tags ?? []),
      new Date().toISOString(),
      srv.install_job ?? null,
      srv.domain ?? "",
      srv.port ?? null,
      srv.public_port ?? null,
    );
}

/** Setel domain khusus server (mis. play.domainmu.my.id). Kosong = kembali host:port. */
export function dbSetServerDomain(id: string, domain: string): void {
  getDb().prepare("UPDATE servers SET domain = ? WHERE id = ?").run(domain.trim(), id);
}

/** Isi url/token/tags saat provisioning selesai; kosongkan penanda installing. */
export function dbCompleteServer(
  id: string,
  patch: { url: string; token: string; host: string; tags?: string[]; port?: number; public_port?: number },
): boolean {
  const sets = ["url = ?", "token = ?", "host = ?", "install_job = NULL"];
  const args: Array<string | number | null> = [patch.url, patch.token, patch.host];
  if (patch.tags !== undefined) {
    sets.push("tags = ?");
    args.push(JSON.stringify(patch.tags));
  }
  if (patch.port !== undefined) {
    sets.push("port = ?");
    args.push(patch.port);
  }
  if (patch.public_port !== undefined) {
    sets.push("public_port = ?");
    args.push(patch.public_port);
  }
  return Number(getDb().prepare(`UPDATE servers SET ${sets.join(", ")} WHERE id = ?`).run(...args, id).changes) > 0;
}

export function dbDeleteServer(id: string): boolean {
  const res = getDb().prepare("DELETE FROM servers WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

// ---------- hosts ----------

type HostRowDb = { ip: string; url: string; token: string; created_at: string; domain: string | null; ports: string; port_pairs: string };

function hostPorts(raw: string): number[] {
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? (v as number[]) : [];
  } catch {
    return [];
  }
}

/** Pasangan [listen, publik]; listen==publik bila pasangan tak ada. */
function hostPairs(row: HostRowDb): Array<[number, number]> {
  try {
    const v = JSON.parse(row.port_pairs) as unknown;
    if (Array.isArray(v)) return (v as Array<[number, number]>) ?? [];
  } catch {
    /* pasangan kosong = listen=publik */
  }
  return hostPorts(row.ports).map((p) => [p, p]);
}

export function dbListHosts(): HostRecord[] {
  const rows = getDb().prepare("SELECT * FROM hosts ORDER BY ip ASC").all() as HostRowDb[];
  return rows.map((r) => ({ host: r.ip, url: r.url, token: r.token, domain: r.domain ?? "", ports: hostPorts(r.ports), port_pairs: hostPairs(r) }));
}

export function dbFindHost(ip: string): HostRecord | null {
  const row = getDb().prepare("SELECT * FROM hosts WHERE ip = ?").get(ip) as HostRowDb | undefined;
  return row ? { host: row.ip, url: row.url, token: row.token, domain: row.domain ?? "", ports: hostPorts(row.ports), port_pairs: hostPairs(row) } : null;
}

export function dbUpsertHost(host: HostRecord): void {
  getDb()
    .prepare(
      `INSERT INTO hosts (ip, url, token, created_at, domain, ports, port_pairs) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(ip) DO UPDATE SET url = excluded.url, token = excluded.token`,
    )
    .run(host.host, host.url, host.token, new Date().toISOString(), host.domain ?? "", JSON.stringify(host.ports ?? []), JSON.stringify(host.port_pairs ?? []));
}

/** Setel domain + daftar port node (dipakai wizard untuk server baru di node itu). */
export function dbSetHostPorts(ip: string, domain: string, ports: number[], portPairs: Array<[number, number]>): void {
  getDb().prepare("UPDATE hosts SET domain = ?, ports = ?, port_pairs = ? WHERE ip = ?").run(domain.trim(), JSON.stringify(ports), JSON.stringify(portPairs), ip);
}

// ---------- alokasi port per node ----------

/** Pasangan [listen, publik] bebas pertama dari node; mencatatnya. */
export function dbAllocPortPair(host: string): { port: number; public_port: number } | null {
  const node = dbFindHost(host);
  if (!node) return null;
  const used = new Set(
    (getDb().prepare("SELECT port FROM node_ports WHERE host = ? AND in_use = 1").all(host) as Array<{ port: number }>).map((r) => r.port),
  );
  const pairs = node.port_pairs?.length ? node.port_pairs : (node.ports ?? []).map((p): [number, number] => [p, p]);
  for (const [listen, pub] of pairs) {
    if (used.has(listen)) continue;
    getDb().prepare("INSERT OR IGNORE INTO node_ports (host, port, public_port, in_use) VALUES (?, ?, ?, 1)").run(host, listen, pub);
    return { port: listen, public_port: pub };
  }
  return null;
}

/**
 * Pakai pasangan TERTENTU dari node dan tandai terpakai.
 * Dipakai saat permintaan menyebut port listen yang memang ada di alokasi node;
 * port di luar daftar itu ditolak supaya alamat publik tidak menunjuk ke mana
 * pun yang tidak dibuka router.
 */
export function dbReservePortPair(host: string, listen: number): { port: number; public_port: number } | null {
  const node = dbFindHost(host);
  if (!node) return null;
  const pairs = node.port_pairs?.length ? node.port_pairs : (node.ports ?? []).map((p): [number, number] => [p, p]);
  const found = pairs.find(([a]) => a === listen);
  if (!found) return null;
  getDb().prepare("INSERT OR IGNORE INTO node_ports (host, port, public_port, in_use) VALUES (?, ?, ?, 1)").run(host, found[0], found[1]);
  return { port: found[0], public_port: found[1] };
}

/** Port listen bebas berikutnya (tanpa pasangan publik). */
export function dbAllocPort(host: string): number | null {
  return dbAllocPortPair(host)?.port ?? null;
}

/**
 * Rekam alokasi port yang benar-benar dipakai server pada node, lalu tandai
 * pasangannya terpakai. `node_ports` ber-primary-key (host, port), jadi
 * `INSERT OR REPLACE` dipakai supaya pasangan publik ikut terbarui bila
 * daftar alokasi node diubah setelah alokasi dibuat.
 */
export function dbBindServerPort(host: string, listen: number, pub: number): void {
  getDb()
    .prepare("INSERT OR REPLACE INTO node_ports (host, port, public_port, in_use) VALUES (?, ?, ?, 1)")
    .run(host, listen, pub);
}

/** Tandai port tidak terpakai lagi (server dihapus). */
export function dbFreePort(host: string, port: number): void {
  getDb().prepare("UPDATE node_ports SET in_use = 0 WHERE host = ? AND port = ?").run(host, port);
}

export function dbDeleteHost(ip: string): boolean {
  const res = getDb().prepare("DELETE FROM hosts WHERE ip = ?").run(ip);
  return Number(res.changes) > 0;
}

// ---------- audit ----------

export function audit(action: string, target: string | null, result: string, detail?: unknown): void {
  try {
    getDb()
      .prepare("INSERT INTO audit (ts, action, target, result, detail) VALUES (?, ?, ?, ?, ?)")
      .run(
        new Date().toISOString(),
        action,
        target,
        result,
        detail === undefined ? null : JSON.stringify(detail).slice(0, 4000),
      );
  } catch {
    /* jejak audit tidak boleh menggagalkan aksi utama */
  }
}

export type AuditEntry = { id: number; ts: string; action: string; target: string | null; result: string; detail: string | null };

export function dbRecentAudit(limit = 50): AuditEntry[] {
  return getDb().prepare("SELECT * FROM audit ORDER BY id DESC LIMIT ?").all(limit) as AuditEntry[];
}

/** Jejak untuk satu server — dipakai tab Activity di halaman detail. */
export function dbServerAudit(serverId: string, limit = 100): AuditEntry[] {
  // Buang jejak info Wings (wings.activity = event mentah dari daemon). Tab
  // Activity hanya untuk perubahan yang dilakukan dari panel.
  return getDb()
    .prepare("SELECT * FROM audit WHERE target = ? AND action NOT LIKE 'wings.activity%' ORDER BY id DESC LIMIT ?")
    .all(serverId, Math.min(Math.max(limit, 1), 500)) as AuditEntry[];
}

// ---------- schedules ----------

export type ScheduleAction = "backup" | "start" | "stop" | "restart";

export type ScheduleRow = {
  id: number;
  server_id: string;
  action: ScheduleAction;
  every_min: number;
  enabled: number;
  last_run: number | null;
  next_run: number;
  last_error: string | null;
  created_at: string;
};

export const SCHEDULE_ACTIONS: readonly ScheduleAction[] = ["backup", "start", "stop", "restart"] as const;

export function dbListSchedules(serverId: string): ScheduleRow[] {
  return getDb()
    .prepare("SELECT * FROM schedules WHERE server_id = ? ORDER BY id")
    .all(serverId) as ScheduleRow[];
}

export function dbCreateSchedule(serverId: string, action: ScheduleAction, everyMin: number): number {
  const now = Date.now();
  const res = getDb()
    .prepare(
      "INSERT INTO schedules (server_id, action, every_min, enabled, next_run, created_at) VALUES (?, ?, ?, 1, ?, ?)",
    )
    .run(serverId, action, everyMin, now + everyMin * 60_000, new Date(now).toISOString());
  return Number(res.lastInsertRowid);
}

export function dbSetScheduleEnabled(id: number, enabled: boolean): boolean {
  const res = getDb().prepare("UPDATE schedules SET enabled = ? WHERE id = ?").run(enabled ? 1 : 0, id);
  return Number(res.changes) > 0;
}

export function dbDeleteSchedule(id: number): boolean {
  return Number(getDb().prepare("DELETE FROM schedules WHERE id = ?").run(id).changes) > 0;
}

export function dbGetSchedule(id: number): ScheduleRow | undefined {
  return getDb().prepare("SELECT * FROM schedules WHERE id = ?").get(id) as ScheduleRow | undefined;
}

/** Jadwal yang sudah jatuh tempo & aktif. Dibatasi 20 supaya satu tick tak pernah lama. */
export function dbDueSchedules(now = Date.now()): ScheduleRow[] {
  return getDb()
    .prepare("SELECT * FROM schedules WHERE enabled = 1 AND next_run <= ? ORDER BY next_run LIMIT 20")
    .all(now) as ScheduleRow[];
}

/**
 * Catat hasil satu jadwal. `next_run` dimajukan dari SEKARANG, bukan dari jadwal
 * lama — kalau panel sempat mati 3 jam, jadwal tiap 5 menit tidak menumpuk 36
 * kali jalan beruntun.
 */
export function dbMarkScheduleRan(id: number, everyMin: number, error: string | null): void {
  const now = Date.now();
  getDb()
    .prepare("UPDATE schedules SET last_run = ?, next_run = ?, last_error = ? WHERE id = ?")
    .run(now, now + everyMin * 60_000, error, id);
}

// ---------- jobs ----------

export type JobRow = {
  id: number;
  kind: string;
  target: string | null;
  phase: string | null;
  pct: number;
  status: "running" | "done" | "failed";
  error: string | null;
  detail: string | null;
  started_at: string;
  ended_at: string | null;
};

export function dbCreateJob(kind: string, target: string | null, phase = "menyiapkan…"): number {
  const res = getDb()
    .prepare("INSERT INTO jobs (kind, target, phase, pct, status, started_at) VALUES (?, ?, ?, 0, 'running', ?)")
    .run(kind, target, phase, new Date().toISOString());
  return Number(res.lastInsertRowid);
}

export function dbUpdateJob(
  id: number,
  patch: { phase?: string; pct?: number; status?: JobRow["status"]; error?: string | null; detail?: unknown },
): void {
  const sets: string[] = [];
  const values: Array<string | number | null> = [];

  if (patch.phase !== undefined) {
    sets.push("phase = ?");
    values.push(patch.phase);
  }
  if (patch.pct !== undefined) {
    sets.push("pct = ?");
    values.push(Math.max(0, Math.min(100, patch.pct)));
  }
  if (patch.status !== undefined) {
    sets.push("status = ?");
    values.push(patch.status);
    if (patch.status !== "running") {
      sets.push("ended_at = ?");
      values.push(new Date().toISOString());
    }
  }
  if (patch.error !== undefined) {
    sets.push("error = ?");
    values.push(patch.error);
  }
  if (patch.detail !== undefined) {
    sets.push("detail = ?");
    values.push(JSON.stringify(patch.detail).slice(0, 8000));
  }
  if (!sets.length) return;

  values.push(id);
  getDb().prepare(`UPDATE jobs SET ${sets.join(", ")} WHERE id = ?`).run(...values);
}

export function dbGetJob(id: number): JobRow | null {
  return (getDb().prepare("SELECT * FROM jobs WHERE id = ?").get(id) as JobRow | undefined) ?? null;
}

export function dbLatestJob(kind?: string): JobRow | null {
  const sql = kind
    ? "SELECT * FROM jobs WHERE kind = ? ORDER BY id DESC LIMIT 1"
    : "SELECT * FROM jobs ORDER BY id DESC LIMIT 1";
  const args = kind ? [kind] : [];
  return (getDb().prepare(sql).get(...args) as JobRow | undefined) ?? null;
}

export function dbRunningJob(kind?: string): JobRow | null {
  const sql = kind
    ? "SELECT * FROM jobs WHERE kind = ? AND status = 'running' ORDER BY id DESC LIMIT 1"
    : "SELECT * FROM jobs WHERE status = 'running' ORDER BY id DESC LIMIT 1";
  const args = kind ? [kind] : [];
  return (getDb().prepare(sql).get(...args) as JobRow | undefined) ?? null;
}

/** Job yang menggantung (proses mati di tengah jalan) ditandai gagal saat dibaca. */
export function dbReapStaleJobs(maxAgeMs = 30 * 60 * 1000): void {
  const cutoff = new Date(Date.now() - maxAgeMs).toISOString();
  getDb()
    .prepare(
      `UPDATE jobs SET status = 'failed', error = COALESCE(error, 'proses terhenti'),
        ended_at = ? WHERE status = 'running' AND started_at < ?`,
    )
    .run(new Date().toISOString(), cutoff);
}

// ---------- users & grants ----------

export type UserRow = {
  id: number;
  username: string;
  name: string;
  pass_hash: string;
  role: "owner" | "member";
  created_at: string;
  email?: string | null;
  supabase_id?: string | null;
};

export function dbUserBySupabaseId(supabaseId: string): UserRow | null {
  return (getDb().prepare("SELECT * FROM users WHERE supabase_id = ?").get(supabaseId) as UserRow | undefined) ?? null;
}

export function dbLinkSupabaseUser(userId: number, supabaseId: string): void {
  getDb().prepare("UPDATE users SET supabase_id = ? WHERE id = ? AND supabase_id IS NULL").run(supabaseId, userId);
}

/** Akun member dari pendaftaran mandiri di halaman masuk: email + password lokal. */
export function dbCreateMember(input: { email: string; name: string; passHash: string }): UserRow {
  const base = input.email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "") || "user";
  let uname = base;
  let n = 1;
  while (dbUserByUsername(uname)) {
    n += 1;
    uname = `${base}_${n}`;
  }
  getDb()
    .prepare(
      `INSERT INTO users (username, name, pass_hash, role, email, created_at)
       VALUES (?, ?, ?, 'member', ?, ?)`,
    )
    .run(uname, input.name.trim() || uname, input.passHash, input.email.toLowerCase(), new Date().toISOString());
  return dbUserByUsername(uname) as UserRow;
}

export function dbCreateSupabaseMember(input: { supabaseId: string; email: string; name: string }): UserRow {
  const base = input.email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "") || "user";
  let uname = base;
  let n = 1;
  while (dbUserByUsername(uname)) {
    n += 1;
    uname = `${base}_${n}`;
  }
  getDb()
    .prepare(
      `INSERT INTO users (username, name, pass_hash, role, email, supabase_id, created_at)
       VALUES (?, ?, ?, 'member', ?, ?, ?)`,
    )
    .run(uname, input.name.trim() || uname, "!supabase", input.email.toLowerCase(), input.supabaseId, new Date().toISOString());
  return dbUserBySupabaseId(input.supabaseId) as UserRow;
}

export function dbUserByEmail(email: string): UserRow | null {
  return (getDb().prepare("SELECT * FROM users WHERE lower(email) = lower(?)").get(email) as UserRow | undefined) ?? null;
}

export function dbUserByUsername(username: string): UserRow | null {
  return (getDb().prepare("SELECT * FROM users WHERE username = ?").get(username) as UserRow | undefined) ?? null;
}

export function dbUserById(userId: number): UserRow | null {
  return (getDb().prepare("SELECT * FROM users WHERE id = ?").get(userId) as UserRow | undefined) ?? null;
}

export function dbFindUserByIdentifier(identifier: string): UserRow | null {
  const id = identifier.trim().toLowerCase();
  if (!id) return null;
  return id.includes("@") ? dbUserByEmail(id) : dbUserByUsername(id);
}

export function dbUpdatePassword(userId: number, passHash: string): boolean {
  return Number(getDb().prepare("UPDATE users SET pass_hash = ? WHERE id = ?").run(passHash, userId).changes) > 0;
}

export function dbUpsertUser(u: { username: string; name: string; pass_hash: string; role: string }): number {
  getDb()
    .prepare(
      `INSERT INTO users (username, name, pass_hash, role, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(username) DO UPDATE SET name = excluded.name, pass_hash = excluded.pass_hash, role = excluded.role`,
    )
    .run(u.username, u.name, u.pass_hash, u.role, new Date().toISOString());
  return (dbUserByUsername(u.username) as UserRow).id;
}

export function dbListUsers(): Array<Omit<UserRow, "pass_hash">> {
  return getDb()
    .prepare("SELECT id, username, name, role, email, created_at FROM users ORDER BY role, username")
    .all() as Array<Omit<UserRow, "pass_hash">>;
}

/** Buat akun dari panel admin (username dipilih sendiri, tidak diturunkan dari email). */
export function dbCreateUser(input: {
  username: string;
  name: string;
  passHash: string;
  role: "owner" | "member";
  email?: string | null;
}): UserRow {
  if (dbUserByUsername(input.username)) throw new Error(`username "${input.username}" sudah dipakai`);
  if (input.email && dbUserByEmail(input.email)) throw new Error(`email "${input.email}" sudah dipakai`);
  getDb()
    .prepare(
      `INSERT INTO users (username, name, pass_hash, role, email, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.username,
      input.name.trim() || input.username,
      input.passHash,
      input.role,
      input.email ? input.email.toLowerCase() : null,
      new Date().toISOString(),
    );
  return dbUserByUsername(input.username) as UserRow;
}

/** Ubah profil akun. `passHash` kosong = password tidak disentuh. */
export function dbUpdateUser(
  userId: number,
  patch: { name?: string; role?: "owner" | "member"; email?: string | null; passHash?: string },
): boolean {
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  if (patch.name !== undefined) {
    sets.push("name = ?");
    args.push(patch.name.trim());
  }
  if (patch.role !== undefined) {
    sets.push("role = ?");
    args.push(patch.role);
  }
  if (patch.email !== undefined) {
    const email = patch.email ? patch.email.toLowerCase() : null;
    if (email) {
      const dup = getDb().prepare("SELECT id FROM users WHERE lower(email) = ? AND id <> ?").get(email, userId);
      if (dup) throw new Error(`email "${email}" sudah dipakai akun lain`);
    }
    sets.push("email = ?");
    args.push(email);
  }
  if (patch.passHash !== undefined) {
    sets.push("pass_hash = ?");
    args.push(patch.passHash);
  }
  if (!sets.length) return false;
  args.push(userId);
  return Number(getDb().prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).run(...args).changes) > 0;
}

/** Hapus akun beserta sesi, grant, dan saldo tercatat. Server miliknya dilepas. */
export function dbDeleteUser(userId: number): { ok: boolean; released: number; reason?: string } {
  const row = dbUserById(userId);
  if (!row) return { ok: false, released: 0, reason: "akun tidak ada" };
  const owners = Number((getDb().prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'owner'").get() as { n: number }).n);
  if (row.role === "owner" && owners <= 1) return { ok: false, released: 0, reason: "owner terakhir tidak bisa dihapus" };

  const db = getDb();
  const released = Number(
    db.prepare("UPDATE wings_servers SET owner_id = NULL WHERE owner_id = ?").run(userId).changes,
  );
  db.prepare("DELETE FROM grants WHERE user_id = ?").run(userId);
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  db.prepare("DELETE FROM users WHERE id = ?").run(userId);
  return { ok: true, released };
}

export type GrantRow = { user_id: number; server_id: string; role: "operator" | "viewer" };

export function dbListGrants(userId: number): GrantRow[] {
  return getDb().prepare("SELECT * FROM grants WHERE user_id = ? ORDER BY server_id").all(userId) as GrantRow[];
}

export function dbGrant(userId: number, serverId: string, role: string): void {
  getDb()
    .prepare(
      `INSERT INTO grants (user_id, server_id, role) VALUES (?, ?, ?)
       ON CONFLICT(user_id, server_id) DO UPDATE SET role = excluded.role`,
    )
    .run(userId, serverId, role);
}

export function dbRevoke(userId: number, serverId: string): void {
  getDb().prepare("DELETE FROM grants WHERE user_id = ? AND server_id = ?").run(userId, serverId);
}

/** Server yang boleh dilihat satu user. owner = semua. */
export type ServerGrantItem = { user_id: number; username: string; name: string; role: "operator" | "viewer" };

export function dbServerGrants(serverId: string): ServerGrantItem[] {
  return getDb()
    .prepare(
      `SELECT g.user_id, u.username, u.name, g.role
       FROM grants g JOIN users u ON u.id = g.user_id
       WHERE g.server_id = ? ORDER BY u.username`,
    )
    .all(serverId) as ServerGrantItem[];
}

// ---------- sesi ----------

/** Catat sesi baru. `hash` = sha256(token); token mentah tidak pernah masuk DB. */
export function dbCreateSession(hash: string, userId: number, ua: string | null, ip: string | null, expiresMs: number): void {
  getDb()
    .prepare("INSERT INTO sessions (token_hash, user_id, ua, ip, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(hash, userId, ua, ip, new Date().toISOString(), new Date(expiresMs).toISOString());
  // Bersihkan yang sudah kedaluwarsa sekalian, biar tabel tidak tumbuh tanpa batas.
  getDb().prepare("DELETE FROM sessions WHERE expires_at < ?").run(new Date().toISOString());
}

type SessionJoin = { id: number; username: string; name: string; role: "owner" | "member" };

export function dbSessionUser(hash: string): { uid: number; username: string; name: string; role: "owner" | "member" } | null {
  const row = getDb()
    .prepare(
      `SELECT u.id, u.username, u.name, u.role FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(hash, new Date().toISOString()) as SessionJoin | undefined;
  return row ? { uid: row.id, username: row.username, name: row.name, role: row.role } : null;
}

export function dbDeleteSession(hash: string): void {
  getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash);
}

export function dbDeleteUserSessions(userId: number): number {
  return Number(getDb().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId).changes);
}

export function dbDeleteOtherSessions(userId: number, keepHash: string): number {
  return Number(
    getDb().prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").run(userId, keepHash).changes,
  );
}

export function dbListUserSessions(userId: number): Array<{ ua: string | null; ip: string | null; created_at: string }> {
  return getDb()
    .prepare("SELECT ua, ip, created_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as Array<{ ua: string | null; ip: string | null; created_at: string }>;
}

// ---------- kepemilikan server ----------

export function dbSetServerOwner(serverId: string, userId: number | null): boolean {
  return Number(getDb().prepare("UPDATE servers SET owner_id = ? WHERE id = ?").run(userId, serverId).changes) > 0;
}

// ---------- pesanan ----------

export type OrderRowDb = {
  id: number;
  user_id: number;
  username?: string;
  plan: string;
  server_name: string;
  loader: string;
  mc_version: string;
  geyser: number;
  status: "pending" | "provisioning" | "active" | "failed" | "rejected" | "cancelled";
  note: string | null;
  job_id: number | null;
  server_id: string | null;
  error: string | null;
  created_at: string;
  decided_at: string | null;
  decided_by: number | null;
};

export function dbCreateOrder(o: {
  userId: number;
  plan: string;
  serverName: string;
  loader: string;
  mcVersion: string;
  note: string | null;
  geyser?: boolean;
}): number {
  const res = getDb()
    .prepare(
      `INSERT INTO orders (user_id, plan, server_name, loader, mc_version, geyser, status, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    )
    .run(o.userId, o.plan, o.serverName, o.loader, o.mcVersion, o.geyser ? 1 : 0, o.note, new Date().toISOString());
  return Number(res.lastInsertRowid);
}

/** Tanpa userId = semua pesanan (owner). */
export function dbListOrders(userId?: number): OrderRowDb[] {
  const base = `SELECT o.*, u.username FROM orders o LEFT JOIN users u ON u.id = o.user_id`;
  const sql = userId === undefined ? `${base} ORDER BY o.id DESC` : `${base} WHERE o.user_id = ? ORDER BY o.id DESC`;
  const args = userId === undefined ? [] : [userId];
  return getDb().prepare(sql).all(...args) as OrderRowDb[];
}

export function dbGetOrder(id: number): OrderRowDb | null {
  return (
    (getDb()
      .prepare("SELECT o.*, u.username FROM orders o LEFT JOIN users u ON u.id = o.user_id WHERE o.id = ?")
      .get(id) as OrderRowDb | undefined) ?? null
  );
}

export function dbSetOrder(
  id: number,
  patch: {
    status?: OrderRowDb["status"];
    job_id?: number | null;
    server_id?: string | null;
    error?: string | null;
    decided_at?: string | null;
    decided_by?: number | null;
  },
): void {
  const sets: string[] = [];
  const values: Array<string | number | null> = [];
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    sets.push(`${key} = ?`);
    values.push(value as string | number | null);
  }
  if (!sets.length) return;
  values.push(id);
  getDb().prepare(`UPDATE orders SET ${sets.join(", ")} WHERE id = ?`).run(...values);
}

// ---------- saldo ----------

function recordLedger(userId: number, delta: number, balanceAfter: number, ref: string | null): void {
  getDb()
    .prepare("INSERT INTO balance_ledger (user_id, delta, balance_after, ref, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(userId, delta, balanceAfter, ref, new Date().toISOString());
}

export function dbBalance(userId: number): number {
  const row = getDb().prepare("SELECT balance FROM users WHERE id = ?").get(userId) as { balance: number } | undefined;
  return row ? Number(row.balance) : 0;
}

export function dbAddBalance(userId: number, amount: number, ref: string | null = null): number {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("UPDATE users SET balance = balance + ? WHERE id = ?").run(amount, userId);
    const after = dbBalance(userId);
    recordLedger(userId, amount, after, ref);
    db.exec("COMMIT");
    return after;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

/** Potong saldo hanya bila cukup (satu statement, tidak ada balapan antar request). */
export function dbDeductBalance(userId: number, amount: number, ref: string | null = null): { ok: boolean; balance: number } {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const res = db
      .prepare("UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?")
      .run(amount, userId, amount);
    const changed = Number(res.changes) > 0;
    const after = dbBalance(userId);
    if (changed) recordLedger(userId, -amount, after, ref);
    db.exec("COMMIT");
    return { ok: changed, balance: after };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export type TopupRow = {
  id: number;
  user_id: number;
  username?: string;
  amount: number;
  note: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
  created_at: string;
  decided_at: string | null;
  decided_by: number | null;
};

export function dbCreateTopup(userId: number, amount: number, note: string | null): number {
  const res = getDb()
    .prepare("INSERT INTO topups (user_id, amount, note, status, created_at) VALUES (?, ?, ?, 'pending', ?)")
    .run(userId, amount, note, new Date().toISOString());
  return Number(res.lastInsertRowid);
}

/** Tanpa userId = semua permintaan (owner). */
export function dbListTopups(userId?: number): TopupRow[] {
  const base = "SELECT t.*, u.username FROM topups t LEFT JOIN users u ON u.id = t.user_id";
  const sql = userId === undefined ? `${base} ORDER BY t.id DESC` : `${base} WHERE t.user_id = ? ORDER BY t.id DESC`;
  const args = userId === undefined ? [] : [userId];
  return getDb().prepare(sql).all(...args) as TopupRow[];
}

export function dbGetTopup(id: number): TopupRow | null {
  return (
    (getDb()
      .prepare("SELECT t.*, u.username FROM topups t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = ?")
      .get(id) as TopupRow | undefined) ?? null
  );
}

export function dbSetTopup(
  id: number,
  patch: { status?: TopupRow["status"]; decided_at?: string | null; decided_by?: number | null },
): void {
  const sets: string[] = [];
  const values: Array<string | number | null> = [];
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    sets.push(`${key} = ?`);
    values.push(value as string | number | null);
  }
  if (!sets.length) return;
  values.push(id);
  getDb().prepare(`UPDATE topups SET ${sets.join(", ")} WHERE id = ?`).run(...values);
}
