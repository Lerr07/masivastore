// Penyimpanan sisi Wings di SQLite yang sama dengan panel (mc-dash.db).
//
// Sengaja terpisah dari tabel `servers` (itu jalur systemd-agent lama):
// tabel `wings_servers` + `eggs` + `node_config` adalah jalur baru ala
// Pterodactyl. Satu server bisa ada di keduanya saat migrasi; yang dipakai
// Wings adalah tabel ini.

import { randomUUID } from "node:crypto";
import { getDb } from "./db";
import type { Egg, EggRecord, WingsServer } from "./wings";

let ensured = false;

export function ensureWingsSchema(): void {
  if (ensured) return;
  ensured = true;
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS eggs (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid       TEXT NOT NULL UNIQUE,
      name       TEXT NOT NULL,
      data       TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS wings_servers (
      uuid            TEXT PRIMARY KEY,
      server_id       TEXT,
      egg_id          INTEGER NOT NULL,
      name            TEXT NOT NULL,
      description     TEXT,
      image           TEXT NOT NULL,
      startup         TEXT,
      memory_mb       INTEGER NOT NULL DEFAULT 1024,
      swap_mb         INTEGER NOT NULL DEFAULT 0,
      disk_mb         INTEGER NOT NULL DEFAULT 0,
      cpu_percent     INTEGER NOT NULL DEFAULT 0,
      io_weight       INTEGER NOT NULL DEFAULT 500,
      allocation_ip   TEXT NOT NULL DEFAULT '0.0.0.0',
      allocation_port INTEGER NOT NULL,
      extra_ports     TEXT NOT NULL DEFAULT '[]',
      env_json        TEXT NOT NULL DEFAULT '{}',
      suspended       INTEGER NOT NULL DEFAULT 0,
      install_status  TEXT,
      installed_at    TEXT,
      created_at      TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS node_config (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  // Migrasi ringan: kolom baru ditambahkan kalau DB lama belum punya.
  const cols = (db.prepare("PRAGMA table_info(wings_servers)").all() as Array<{ name: string }>).map((c) => c.name);
  if (!cols.includes("skip_install")) db.exec("ALTER TABLE wings_servers ADD COLUMN skip_install INTEGER NOT NULL DEFAULT 0");
  // domain: label subdomain server (mis. "survival"). NULL/kosong = hanya host:port.
  // Domain dasar node disimpan di node_config('domain'); hostname akhir = <domain>.<domain dasar>.
  if (!cols.includes("domain")) db.exec("ALTER TABLE wings_servers ADD COLUMN domain TEXT");
  // owner_id: pemilik server (users.id). NULL = milik admin panel, tidak
  // pernah tampil ke klien. Ini satu-satunya penentu "server siapa".
  if (!cols.includes("owner_id")) db.exec("ALTER TABLE wings_servers ADD COLUMN owner_id INTEGER");
  // public_port: port yang dilihat pemain. Di VPS NAT, Wings bind ke
  // allocation_port (internal) sementara router meneruskan public_port → internal.
  // NULL/kosong = pakai allocation_port apa adanya.
  if (!cols.includes("public_port")) db.exec("ALTER TABLE wings_servers ADD COLUMN public_port INTEGER");
}

// ---------- node_config (token Wings) ----------

export type NodeConfig = { tokenId: string; token: string; uuid: string };

export function getNodeConfig(): NodeConfig | null {
  ensureWingsSchema();
  const rows = getDb()
    .prepare("SELECT key, value FROM node_config WHERE key IN ('token_id','token','uuid')")
    .all() as Array<{ key: string; value: string }>;
  const m = new Map(rows.map((r) => [r.key, r.value]));
  if (!m.get("token") || !m.get("token_id")) return null;
  return { tokenId: m.get("token_id")!, token: m.get("token")!, uuid: m.get("uuid") ?? "" };
}

export function setNodeConfig(cfg: NodeConfig): void {
  ensureWingsSchema();
  const up = getDb().prepare("INSERT INTO node_config(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
  up.run("token_id", cfg.tokenId);
  up.run("token", cfg.token);
  up.run("uuid", cfg.uuid);
}

/** Domain dasar node (mis. "play.masivastore.my.id"); "" bila belum diatur. */
export function getNodeDomain(): string {
  ensureWingsSchema();
  const row = getDb().prepare("SELECT value FROM node_config WHERE key = 'domain'").get() as { value: string } | undefined;
  return (row?.value ?? "").trim().toLowerCase();
}

/** IP/host publik node yang dilihat pemain (mis. IP VPS di balik NAT). */
export function getNodePublicHost(): string {
  ensureWingsSchema();
  const row = getDb().prepare("SELECT value FROM node_config WHERE key = 'public_host'").get() as
    | { value: string }
    | undefined;
  return (row?.value ?? "").trim();
}

/** Port publik yang sudah dipakai server lain — untuk cegah bentrok di panel. */
export function dbUsedPublicPorts(exceptUuid?: string): number[] {
  ensureWingsSchema();
  const rows = (
    exceptUuid
      ? getDb().prepare("SELECT public_port FROM wings_servers WHERE public_port IS NOT NULL AND uuid <> ?").all(exceptUuid)
      : getDb().prepare("SELECT public_port FROM wings_servers WHERE public_port IS NOT NULL").all()
  ) as Array<{ public_port: number }>;
  return rows.map((r) => Number(r.public_port));
}

export function setNodeDomain(domain: string): void {
  ensureWingsSchema();
  getDb()
    .prepare("INSERT INTO node_config(key,value) VALUES('domain',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .run(domain.trim().toLowerCase());
}

export function setNodePublicHost(host: string): void {
  ensureWingsSchema();
  getDb()
    .prepare("INSERT INTO node_config(key,value) VALUES('public_host',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
    .run(host.trim());
}

/** Hostname lengkap server: <domain server>.<domain dasar node>, atau null. */
export function serverHostname(srv: Pick<WingsServer, "domain">, nodeDomain = getNodeDomain()): string | null {
  const label = (srv.domain ?? "").trim().toLowerCase();
  if (!label) return null;
  if (label.includes(".")) return label;
  return nodeDomain ? `${label}.${nodeDomain}` : null;
}

/**
 * Alamat yang diketik pemain. Di balik NAT, port publik ≠ port yang di-bind
 * Wings, jadi tampilkan public_port lebih dulu dan sebut port internal sebagai
 * keterangan admin.
 */
export function serverAddress(
  srv: Pick<WingsServer, "domain" | "allocation_port" | "public_port">,
  opts: { nodeDomain?: string; publicHost?: string } = {},
): { hostname: string | null; host: string; port: number; internalPort: number; domainPort: number | null } {
  const nodeDomain = opts.nodeDomain ?? getNodeDomain();
  const publicHost = opts.publicHost ?? getNodePublicHost();
  const hostname = serverHostname(srv, nodeDomain);
  const internalPort = srv.allocation_port;
  const port = srv.public_port ?? internalPort;
  // Port yang harus ditulis di record SRV: tanpa NAT itu port internal,
  // dengan NAT itu port publik.
  return { hostname, host: hostname ?? (publicHost || "0.0.0.0"), port, internalPort, domainPort: port };
}

// ---------- eggs ----------

type EggRow = { id: number; uuid: string; name: string; data: string };

function rowToEgg(r: EggRow): EggRecord {
  return { id: r.id, uuid: r.uuid, name: r.name, json: JSON.parse(r.data) as Egg };
}

export function dbListEggs(): EggRecord[] {
  ensureWingsSchema();
  return (getDb().prepare("SELECT * FROM eggs ORDER BY name").all() as EggRow[]).map(rowToEgg);
}

export function dbGetEgg(id: number): EggRecord | null {
  ensureWingsSchema();
  const r = getDb().prepare("SELECT * FROM eggs WHERE id = ?").get(id) as EggRow | undefined;
  return r ? rowToEgg(r) : null;
}

/** Impor egg JSON (format Pterodactyl PTDL_v2). Mengembalikan id egg. */
export function dbInsertEgg(json: Egg): number {
  ensureWingsSchema();
  const uuid = randomUUID();
  const now = new Date().toISOString();
  const info = getDb()
    .prepare("INSERT INTO eggs(uuid,name,data,created_at) VALUES(?,?,?,?)")
    .run(uuid, json.name ?? "Tanpa nama", JSON.stringify(json), now);
  return Number(info.lastInsertRowid);
}

// ---------- wings_servers ----------

type WsRow = {
  uuid: string;
  server_id: string | null;
  egg_id: number;
  name: string;
  description: string | null;
  image: string;
  startup: string | null;
  memory_mb: number;
  swap_mb: number;
  disk_mb: number;
  cpu_percent: number;
  io_weight: number;
  allocation_ip: string;
  allocation_port: number;
  public_port?: number | null;
  domain?: string | null;
  owner_id?: number | null;
  extra_ports: string;
  env_json: string;
  suspended: number;
  install_status: string | null;
  installed_at: string | null;
  skip_install: number;
};

function rowToWingsServer(r: WsRow, egg: EggRecord): WingsServer {
  return {
    uuid: r.uuid,
    name: r.name,
    description: r.description,
    egg,
    suspended: r.suspended === 1,
    memory_mb: r.memory_mb,
    swap_mb: r.swap_mb,
    disk_mb: r.disk_mb,
    cpu_percent: r.cpu_percent,
    io_weight: r.io_weight,
    allocation_ip: r.allocation_ip,
    allocation_port: r.allocation_port,
    public_port: r.public_port ?? null,
    domain: r.domain ?? null,
    owner_id: r.owner_id ?? null,
    extra_ports: JSON.parse(r.extra_ports || "[]") as number[],
    env: JSON.parse(r.env_json || "{}") as Record<string, string>,
    image: r.image,
    startup: r.startup,
    status: r.install_status,
    skip_install: r.skip_install === 1,
  };
}

function fetchWingsServerRows(where: string, arg?: string): WingsServer[] {
  ensureWingsSchema();
  const rows = (
    arg === undefined
      ? getDb().prepare(`SELECT * FROM wings_servers ${where}`).all()
      : getDb().prepare(`SELECT * FROM wings_servers ${where}`).all(arg)
  ) as WsRow[];
  const out: WingsServer[] = [];
  for (const r of rows) {
    const egg = dbGetEgg(r.egg_id);
    if (!egg) continue;
    out.push(rowToWingsServer(r, egg));
  }
  return out;
}

export function dbListWingsServers(): WingsServer[] {
  return fetchWingsServerRows("ORDER BY name");
}

export function dbFindWingsServer(uuid: string): WingsServer | null {
  return fetchWingsServerRows("WHERE uuid = ?", uuid)[0] ?? null;
}

export type NewWingsServer = {
  server_id?: string | null;
  egg_id: number;
  name: string;
  description?: string | null;
  image: string;
  startup?: string | null;
  memory_mb?: number;
  swap_mb?: number;
  disk_mb?: number;
  cpu_percent?: number;
  io_weight?: number;
  allocation_ip?: string;
  allocation_port: number;
  /** Port publik (NAT). Kosong = sama dengan allocation_port. */
  public_port?: number | null;
  owner_id?: number | null;
  extra_ports?: number[];
  env?: Record<string, string>;
  suspended?: boolean;
  /** true = lewati install script egg; dipakai migrasi data server lama. */
  skip_install?: boolean;
};

export function dbInsertWingsServer(input: NewWingsServer): string {
  ensureWingsSchema();
  const uuid = randomUUID();
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO wings_servers(uuid,server_id,egg_id,name,description,image,startup,memory_mb,swap_mb,disk_mb,cpu_percent,io_weight,allocation_ip,allocation_port,public_port,owner_id,extra_ports,env_json,suspended,skip_install,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      uuid,
      input.server_id ?? null,
      input.egg_id,
      input.name,
      input.description ?? null,
      input.image,
      input.startup ?? null,
      input.memory_mb ?? 1024,
      input.swap_mb ?? 0,
      input.disk_mb ?? 0,
      input.cpu_percent ?? 0,
      input.io_weight ?? 500,
      input.allocation_ip ?? "0.0.0.0",
      input.allocation_port,
      input.public_port ?? null,
      input.owner_id ?? null,
      JSON.stringify(input.extra_ports ?? []),
      JSON.stringify(input.env ?? {}),
      input.suspended ? 1 : 0,
      input.skip_install ? 1 : 0,
      now,
    );
  return uuid;
}

/** Dipanggil dari POST install status. successful=false → install_failed. */
export function dbSetInstallStatus(uuid: string, successful: boolean, reinstall: boolean): void {
  ensureWingsSchema();
  const status = successful ? null : reinstall ? "reinstall_failed" : "install_failed";
  getDb()
    .prepare("UPDATE wings_servers SET install_status = ?, installed_at = ? WHERE uuid = ?")
    .run(status, new Date().toISOString(), uuid);
}

export type WingsServerPatch = {
  name?: string;
  description?: string | null;
  image?: string;
  startup?: string | null;
  memory_mb?: number;
  disk_mb?: number;
  cpu_percent?: number;
  allocation_port?: number;
  public_port?: number | null;
  domain?: string | null;
  owner_id?: number | null;
  suspended?: boolean;
  env?: Record<string, string>;
};

/** Perbarui kolom server yang boleh diubah dari panel (halaman detail). */
export function dbUpdateWingsServer(uuid: string, patch: WingsServerPatch): boolean {
  ensureWingsSchema();
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  const put = (col: string, val: string | number | null) => {
    sets.push(`${col} = ?`);
    args.push(val);
  };
  if (patch.name !== undefined) put("name", patch.name);
  if (patch.description !== undefined) put("description", patch.description);
  if (patch.image !== undefined) put("image", patch.image);
  if (patch.startup !== undefined) put("startup", patch.startup);
  if (patch.memory_mb !== undefined) put("memory_mb", patch.memory_mb);
  if (patch.disk_mb !== undefined) put("disk_mb", patch.disk_mb);
  if (patch.cpu_percent !== undefined) put("cpu_percent", patch.cpu_percent);
  if (patch.allocation_port !== undefined) put("allocation_port", patch.allocation_port);
  if (patch.public_port !== undefined) put("public_port", patch.public_port);
  if (patch.domain !== undefined) put("domain", patch.domain);
  if (patch.owner_id !== undefined) put("owner_id", patch.owner_id);
  if (patch.suspended !== undefined) put("suspended", patch.suspended ? 1 : 0);
  if (patch.env !== undefined) put("env_json", JSON.stringify(patch.env));
  if (sets.length === 0) return false;
  args.push(uuid);
  const info = getDb().prepare(`UPDATE wings_servers SET ${sets.join(", ")} WHERE uuid = ?`).run(...args);
  return (info as { changes: number }).changes > 0;
}

export function dbDeleteWingsServer(uuid: string): boolean {
  ensureWingsSchema();
  const info = getDb().prepare("DELETE FROM wings_servers WHERE uuid = ?").run(uuid);
  return Number(info.changes) > 0;
}
