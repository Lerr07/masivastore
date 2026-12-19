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
      provision_status TEXT,
      provision_error  TEXT,
      geyser           INTEGER NOT NULL DEFAULT 0,
      created_at      TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS node_ports (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      node_id     INTEGER NOT NULL,
      port        INTEGER NOT NULL,
      public_port INTEGER,
      note        TEXT,
      server_uuid TEXT,
      created_at  TEXT NOT NULL,
      UNIQUE(node_id, port)
    );
    CREATE TABLE IF NOT EXISTS node_config (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS locations (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      short       TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      created_at  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS nests (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      created_at  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS nodes (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid         TEXT NOT NULL UNIQUE,
      name         TEXT NOT NULL,
      fqdn         TEXT NOT NULL,
      scheme       TEXT NOT NULL DEFAULT 'http',
      daemon_port  INTEGER NOT NULL DEFAULT 8080,
      sftp_port    INTEGER NOT NULL DEFAULT 2022,
      behind_proxy INTEGER NOT NULL DEFAULT 0,
      token_id     TEXT NOT NULL DEFAULT '',
      token        TEXT NOT NULL DEFAULT '',
      domain       TEXT NOT NULL DEFAULT '',
      public_host  TEXT NOT NULL DEFAULT '',
      memory_mb    INTEGER NOT NULL DEFAULT 0,
      disk_mb      INTEGER NOT NULL DEFAULT 0,
      created_at   TEXT NOT NULL
    );
  `);
  // Migrasi ringan: kolom baru ditambahkan kalau DB lama belum punya.
  // node_ports lama (host/port/in_use) tidak kompatibel — simpan sebagai *_old, buat skema baru.
  const portCols = (db.prepare("PRAGMA table_info(node_ports)").all() as Array<{ name: string }>).map((c) => c.name);
  if (portCols.length && !portCols.includes("node_id")) {
    db.exec(`
      DROP TABLE IF EXISTS node_ports_old;
      ALTER TABLE node_ports RENAME TO node_ports_old;
      CREATE TABLE node_ports (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        node_id     INTEGER NOT NULL,
        port        INTEGER NOT NULL,
        public_port INTEGER,
        note        TEXT,
        server_uuid TEXT,
        created_at  TEXT NOT NULL,
        UNIQUE(node_id, port)
      );
      INSERT INTO node_ports (node_id,port,public_port,server_uuid,created_at)
      SELECT 1,port,public_port,CASE WHEN in_use=1 THEN 'legacy' ELSE NULL END,datetime('now') FROM node_ports_old;
      DROP TABLE node_ports_old;
    `);
  }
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
  // node_id: mesin mana yang menjalankan server ini. NULL = node lokal (id 1),
  // supaya baris lama tetap jalan tanpa migrasi data.
  if (!cols.includes("node_id")) db.exec("ALTER TABLE wings_servers ADD COLUMN node_id INTEGER");
  // Provisioning: installing → installing-geyser → configuring → starting → running.
  // Dipisah dari install_status (itu milik webhook Wings untuk hasil install egg).
  if (!cols.includes("provision_status")) db.exec("ALTER TABLE wings_servers ADD COLUMN provision_status TEXT");
  if (!cols.includes("provision_error")) db.exec("ALTER TABLE wings_servers ADD COLUMN provision_error TEXT");
  if (!cols.includes("geyser")) db.exec("ALTER TABLE wings_servers ADD COLUMN geyser INTEGER NOT NULL DEFAULT 0");
  // nodes.ssh_port: port SSH mesin node yang dipakai panel untuk sshfs volume
  // remote (mis. 2024 = tunnel node → VPS). NULL/kosong = node tanpa volume remote.
  const nodeCols = (db.prepare("PRAGMA table_info(nodes)").all() as Array<{ name: string }>).map((c) => c.name);
  if (!nodeCols.includes("ssh_port")) db.exec("ALTER TABLE nodes ADD COLUMN ssh_port INTEGER");
  // location_id: lokasi node (baris pertama di `locations`). NULL = belum ditugaskan.
  if (!nodeCols.includes("location_id")) db.exec("ALTER TABLE nodes ADD COLUMN location_id INTEGER");
  // sftp_enabled: buka SFTP publik untuk node ini (port di-bind Wings).
  if (!nodeCols.includes("sftp_enabled")) db.exec("ALTER TABLE nodes ADD COLUMN sftp_enabled INTEGER NOT NULL DEFAULT 1");
  // eggs.nest_id: nest pemilik egg (Minecraft, Source, …). NULL = belum masuk nest.
  const eggCols = (db.prepare("PRAGMA table_info(eggs)").all() as Array<{ name: string }>).map((c) => c.name);
  if (!eggCols.includes("nest_id")) db.exec("ALTER TABLE eggs ADD COLUMN nest_id INTEGER");
  if (!eggCols.includes("description")) db.exec("ALTER TABLE eggs ADD COLUMN description TEXT");
  seedLocalNode();
}

// ---------- locations ----------

export type LocationRow = { id: number; short: string; description: string; created_at: string };

/** Lokasi = grup node (ala Pterodactyl). Node wajib punya satu sebelum didaftarkan. */
export function dbListLocations(): LocationRow[] {
  ensureWingsSchema();
  return getDb().prepare("SELECT * FROM locations ORDER BY short").all() as LocationRow[];
}

export function dbGetLocation(id: number): LocationRow | null {
  ensureWingsSchema();
  return (getDb().prepare("SELECT * FROM locations WHERE id = ?").get(id) as LocationRow | undefined) ?? null;
}

export function dbInsertLocation(short: string, description = ""): number {
  ensureWingsSchema();
  const dup = getDb().prepare("SELECT id FROM locations WHERE lower(short) = lower(?)").get(short) as
    | { id: number }
    | undefined;
  if (dup) throw new Error(`lokasi "${short}" sudah ada`);
  const info = getDb()
    .prepare("INSERT INTO locations(short,description,created_at) VALUES(?,?,?)")
    .run(short, description, new Date().toISOString());
  return Number(info.lastInsertRowid);
}

export function dbUpdateLocation(id: number, patch: { short?: string; description?: string }): boolean {
  ensureWingsSchema();
  const sets: string[] = [];
  const args: string[] = [];
  if (patch.short !== undefined) {
    const dup = getDb().prepare("SELECT id FROM locations WHERE lower(short) = lower(?) AND id <> ?").get(patch.short, id);
    if (dup) throw new Error(`lokasi "${patch.short}" sudah ada`);
    sets.push("short = ?");
    args.push(patch.short);
  }
  if (patch.description !== undefined) {
    sets.push("description = ?");
    args.push(patch.description);
  }
  if (!sets.length) return false;
  args.push(String(id));
  return Number(getDb().prepare(`UPDATE locations SET ${sets.join(", ")} WHERE id = ?`).run(...args).changes) > 0;
}

/** Lokasi hanya boleh dihapus kalau tidak ada node di dalamnya. */
export function dbDeleteLocation(id: number): { ok: boolean; reason?: string } {
  ensureWingsSchema();
  const used = (getDb().prepare("SELECT COUNT(*) AS n FROM nodes WHERE location_id = ?").get(id) as { n: number }).n;
  if (Number(used) > 0) return { ok: false, reason: `masih ada ${used} node di lokasi ini` };
  getDb().prepare("DELETE FROM locations WHERE id = ?").run(id);
  return { ok: true };
}

export function dbCountNodesInLocation(id: number): number {
  ensureWingsSchema();
  return Number((getDb().prepare("SELECT COUNT(*) AS n FROM nodes WHERE location_id = ?").get(id) as { n: number }).n);
}

// ---------- nests ----------

export type NestRow = { id: number; name: string; description: string; created_at: string; eggs?: number };

/** Nest = grup egg (Minecraft, Source, …). Egg tanpa nest tetap bisa dipakai. */
export function dbListNests(): NestRow[] {
  ensureWingsSchema();
  return getDb()
    .prepare(
      `SELECT n.*, (SELECT COUNT(*) FROM eggs e WHERE e.nest_id = n.id) AS eggs
       FROM nests n ORDER BY n.name`,
    )
    .all() as NestRow[];
}

export function dbInsertNest(name: string, description = ""): number {
  ensureWingsSchema();
  const dup = getDb().prepare("SELECT id FROM nests WHERE lower(name) = lower(?)").get(name) as { id: number } | undefined;
  if (dup) throw new Error(`nest "${name}" sudah ada`);
  const info = getDb()
    .prepare("INSERT INTO nests(name,description,created_at) VALUES(?,?,?)")
    .run(name, description, new Date().toISOString());
  return Number(info.lastInsertRowid);
}

export function dbDeleteNest(id: number): { ok: boolean; reason?: string } {
  ensureWingsSchema();
  const eggs = (getDb().prepare("SELECT COUNT(*) AS n FROM eggs WHERE nest_id = ?").get(id) as { n: number }).n;
  if (Number(eggs) > 0) return { ok: false, reason: `masih ada ${eggs} egg di nest ini` };
  getDb().prepare("DELETE FROM nests WHERE id = ?").run(id);
  return { ok: true };
}

/** Pindahkan egg ke nest lain (NULL = keluarkan dari nest). */
export function dbSetEggNest(eggId: number, nestId: number | null): boolean {
  ensureWingsSchema();
  return Number(getDb().prepare("UPDATE eggs SET nest_id = ? WHERE id = ?").run(nestId, eggId).changes) > 0;
}

// ---------- nodes ----------

export type NodeRow = {
  id: number;
  uuid: string;
  name: string;
  fqdn: string;
  scheme: string;
  daemon_port: number;
  sftp_port: number;
  behind_proxy: number;
  token_id: string;
  token: string;
  domain: string;
  public_host: string;
  memory_mb: number;
  disk_mb: number;
  /** Port SSH mesin node untuk sshfs volume remote; NULL = volume tak dijangkau. */
  ssh_port: number | null;
  /** Lokasi node (baris `locations`); NULL = belum ditugaskan. */
  location_id: number | null;
  /** 1 = Wings membuka SFTP publik di node ini. */
  sftp_enabled: number;
};

/**
 * Node lokal (id 1) diisi dari `node_config` lama supaya instalasi yang sudah
 * jalan tidak berubah perilaku: token, domain, dan host publik tetap sama.
 */
function seedLocalNode(): void {
  const db = getDb();
  const has = db.prepare("SELECT COUNT(*) AS n FROM nodes").get() as { n: number };
  if (Number(has.n) > 0) return;
  const m = new Map(
    (db.prepare("SELECT key, value FROM node_config").all() as Array<{ key: string; value: string }>).map((r) => [
      r.key,
      r.value,
    ]),
  );
  // WINGS_URL lama (mis. http://127.0.0.1:8080) jadi fqdn node pertama.
  const url = process.env.WINGS_URL ?? "http://127.0.0.1:8080";
  let host = "127.0.0.1";
  let port = 8080;
  try {
    const u = new URL(url);
    host = u.hostname;
    port = Number(u.port) || 8080;
  } catch {
    /* biarkan default */
  }
  db.prepare(
    `INSERT INTO nodes(uuid,name,fqdn,scheme,daemon_port,sftp_port,token_id,token,domain,public_host,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    m.get("uuid") ?? randomUUID(),
    "lokal",
    host,
    url.startsWith("https") ? "https" : "http",
    port,
    2022,
    m.get("token_id") ?? "",
    m.get("token") ?? "",
    m.get("domain") ?? "",
    m.get("public_host") ?? "",
    new Date().toISOString(),
  );
}

export function dbListNodes(): NodeRow[] {
  ensureWingsSchema();
  return getDb().prepare("SELECT * FROM nodes ORDER BY id").all() as NodeRow[];
}

export function dbGetNode(id: number): NodeRow | null {
  ensureWingsSchema();
  return (getDb().prepare("SELECT * FROM nodes WHERE id = ?").get(id) as NodeRow | undefined) ?? null;
}

/** Node pertama — dipakai kalau baris server belum punya node_id. */
export function dbLocalNode(): NodeRow | null {
  return dbListNodes()[0] ?? null;
}

/** Cari node dari header Wings→panel (`<token_id>.<token>`); null bila tak cocok. */
export function dbNodeByToken(header: string | null): NodeRow | null {
  if (!header?.startsWith("Bearer ")) return null;
  const got = header.slice(7).trim();
  for (const n of dbListNodes()) {
    const want = `${n.token_id}.${n.token}`;
    if (got.length !== want.length) continue;
    let diff = 0;
    for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
    if (diff === 0) return n;
  }
  return null;
}

export type NodePatch = Partial<
  Pick<
    NodeRow,
    | "name"
    | "fqdn"
    | "scheme"
    | "daemon_port"
    | "sftp_port"
    | "behind_proxy"
    | "token_id"
    | "token"
    | "domain"
    | "public_host"
    | "memory_mb"
    | "disk_mb"
    | "ssh_port"
    | "location_id"
    | "sftp_enabled"
  >
>;

export function dbInsertNode(input: { uuid: string; name: string; fqdn: string } & NodePatch): number {
  ensureWingsSchema();
  const info = getDb()
    .prepare(
      `INSERT INTO nodes(uuid,name,fqdn,scheme,daemon_port,sftp_port,behind_proxy,token_id,token,domain,public_host,memory_mb,disk_mb,location_id,sftp_enabled,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      input.uuid,
      input.name,
      input.fqdn,
      input.scheme ?? "http",
      input.daemon_port ?? 8080,
      input.sftp_port ?? 2022,
      input.behind_proxy ?? 0,
      input.token_id ?? "",
      input.token ?? "",
      input.domain ?? "",
      input.public_host ?? "",
      input.memory_mb ?? 0,
      input.disk_mb ?? 0,
      input.location_id ?? null,
      input.sftp_enabled ?? 1,
      new Date().toISOString(),
    );
  return Number(info.lastInsertRowid);
}

export function dbUpdateNode(id: number, patch: NodePatch): boolean {
  ensureWingsSchema();
  const sets: string[] = [];
  const args: (string | number)[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    sets.push(`${k} = ?`);
    args.push(v as string | number);
  }
  if (!sets.length) return false;
  args.push(id);
  const info = getDb().prepare(`UPDATE nodes SET ${sets.join(", ")} WHERE id = ?`).run(...args);
  return Number(info.changes) > 0;
}

/** Hapus node; server di node itu harus sudah kosong. */
export function dbDeleteNode(id: number): { ok: boolean; reason?: string } {
  ensureWingsSchema();
  const used = getDb()
    .prepare("SELECT COUNT(*) AS n FROM wings_servers WHERE COALESCE(node_id, 1) = ?")
    .get(id) as { n: number };
  if (Number(used.n) > 0) return { ok: false, reason: `masih ada ${used.n} server di node ini` };
  getDb().prepare("DELETE FROM nodes WHERE id = ?").run(id);
  return { ok: true };
}

// ---------- node default ----------

/**
 * Node yang dipakai saat pembuat server TIDAK menyebut node (mis. pesanan klien
 * yang disetujui admin tanpa pilih node, atau alokasi tanpa node_id).
 *
 * Sengaja terpisah dari dbLocalNode(): node "lokal" adalah tempat panel membaca
 * volume di filesystemnya sendiri (volumeRootFor), sedangkan default_node murni
 * pilihan kebijakan admin dan boleh menunjuk node remote mana pun.
 */
export function dbDefaultNodeId(): number {
  ensureWingsSchema();
  const row = getDb().prepare("SELECT value FROM node_config WHERE key = 'default_node'").get() as
    | { value: string }
    | undefined;
  const id = Number(row?.value);
  if (Number.isInteger(id) && dbGetNode(id)) return id;
  return dbLocalNode()?.id ?? 1;
}

/** Set node default. nodeId harus ada; 0/null = kembali ke node lokal. */
export function dbSetDefaultNodeId(nodeId: number | null): void {
  ensureWingsSchema();
  if (!nodeId) {
    getDb().prepare("DELETE FROM node_config WHERE key = 'default_node'").run();
    return;
  }
  if (!dbGetNode(nodeId)) throw new Error("node tidak ada");
  getDb()
    .prepare("INSERT INTO node_config(key,value) VALUES('default_node',?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(String(nodeId));
}

// ---------- node_config (kompat: token node pertama) ----------

export type NodeConfig = { tokenId: string; token: string; uuid: string };

/** Token node pertama. Dipertahankan untuk pemanggil lama; kode baru pakai dbGetNode. */
export function getNodeConfig(): NodeConfig | null {
  const n = dbLocalNode();
  if (!n?.token || !n?.token_id) return null;
  return { tokenId: n.token_id, token: n.token, uuid: n.uuid };
}

export function setNodeConfig(cfg: NodeConfig): void {
  ensureWingsSchema();
  const n = dbLocalNode();
  if (n) {
    dbUpdateNode(n.id, { token_id: cfg.tokenId, token: cfg.token, ...(cfg.uuid ? { uuid: cfg.uuid } : {}) });
  }
}

/** Domain dasar node (mis. "play.masivastore.my.id"); "" bila belum diatur. */
export function getNodeDomain(nodeId?: number | null): string {
  const n = nodeId ? dbGetNode(nodeId) : dbLocalNode();
  return (n?.domain ?? "").trim().toLowerCase();
}

/** IP/host publik node yang dilihat pemain (mis. IP VPS di balik NAT). */
export function getNodePublicHost(nodeId?: number | null): string {
  const n = nodeId ? dbGetNode(nodeId) : dbLocalNode();
  return (n?.public_host ?? "").trim();
}

/**
 * Port publik yang sudah dipakai server lain di node yang sama. Port boleh
 * sama antar node — router tiap mesin punya ruang portnya sendiri.
 */
export function dbUsedPublicPorts(exceptUuid?: string, nodeId?: number | null): number[] {
  ensureWingsSchema();
  const nid = nodeId ?? dbLocalNode()?.id ?? 1;
  const sql =
    "SELECT public_port FROM wings_servers WHERE public_port IS NOT NULL AND COALESCE(node_id,1) = ?" +
    (exceptUuid ? " AND uuid <> ?" : "");
  const rows = (
    exceptUuid
      ? getDb().prepare(sql).all(nid, exceptUuid)
      : getDb().prepare(sql).all(nid)
  ) as Array<{ public_port: number }>;
  return rows.map((r) => Number(r.public_port));
}

export function setNodeDomain(domain: string, nodeId?: number | null): void {
  const n = nodeId ? dbGetNode(nodeId) : dbLocalNode();
  if (n) dbUpdateNode(n.id, { domain: domain.trim().toLowerCase() });
}

export function setNodePublicHost(host: string, nodeId?: number | null): void {
  const n = nodeId ? dbGetNode(nodeId) : dbLocalNode();
  if (n) dbUpdateNode(n.id, { public_host: host.trim() });
}

/** Hostname lengkap server: <domain server>.<domain dasar node>, atau null. */
export type NodePortRow = {
  id: number;
  node_id: number;
  port: number;
  public_port: number | null;
  note: string | null;
  server_uuid: string | null;
};

/** Semua alokasi port milik satu node (terpakai maupun bebas). */
export function dbListNodePorts(nodeId: number): NodePortRow[] {
  ensureWingsSchema();
  return getDb()
    .prepare("SELECT id,node_id,port,public_port,note,server_uuid FROM node_ports WHERE node_id = ? ORDER BY port")
    .all(nodeId) as NodePortRow[];
}

/** Satu alokasi bebas (belum dipakai server) di node itu — dipakai saat buat server. */
export function dbTakeFreePort(nodeId: number): NodePortRow | null {
  ensureWingsSchema();
  const r = getDb()
    .prepare("SELECT id,node_id,port,public_port,note,server_uuid FROM node_ports WHERE node_id = ? AND server_uuid IS NULL ORDER BY port LIMIT 1")
    .get(nodeId) as NodePortRow | undefined;
  return r ?? null;
}

/** Alokasi terpakai oleh server tertentu. */
export function dbServerPort(nodeId: number, serverUuid: string): NodePortRow | null {
  ensureWingsSchema();
  const r = getDb()
    .prepare("SELECT id,node_id,port,public_port,note,server_uuid FROM node_ports WHERE node_id = ? AND server_uuid = ? ORDER BY port LIMIT 1")
    .get(nodeId, serverUuid) as NodePortRow | undefined;
  return r ?? null;
}

/** Tambah satu port ke kolam node. `port` kosong = ambil nomor bebas berikutnya. */
export function dbAddNodePort(
  nodeId: number,
  input: { port?: number; public_port?: number | null; note?: string | null },
): NodePortRow {
  ensureWingsSchema();
  const db = getDb();
  let port = Math.floor(Number(input.port) || 0);
  if (!port) {
    // Nomor bebas: 25600 ke atas, lewati yang sudah ada di node ini.
    const used = new Set(dbListNodePorts(nodeId).map((p) => p.port));
    port = 25600;
    while (used.has(port)) port++;
  }
  if (port < 1 || port > 65535) throw new Error("port harus 1–65535");
  if (dbListNodePorts(nodeId).some((p) => p.port === port)) throw new Error(`port ${port} sudah ada di kolam node ini`);
  const publicPort = input.public_port ? Math.floor(Number(input.public_port)) : null;
  if (publicPort) {
    // Port publik = yang dibuka router; tak boleh kembar dalam satu node.
    const clash = dbListNodePorts(nodeId).find((p) => p.public_port === publicPort);
    if (clash) throw new Error(`port publik ${publicPort} sudah dipakai port ${clash.port}`);
  }
  db.prepare("INSERT INTO node_ports(node_id,port,public_port,note,server_uuid,created_at) VALUES(?,?,?,?,NULL,?)").run(
    nodeId,
    port,
    publicPort,
    input.note?.trim() || null,
    new Date().toISOString(),
  );
  return dbListNodePorts(nodeId).find((p) => p.port === port)!;
}

/**
 * Ubah satu alokasi (port publik / catatan). Port dasarnya tidak digeser.
 * Server yang memakai alokasi ini ikut disesuaikan public_port-nya, jadi
 * kolom wings_servers.public_port selalu cermin dari kolam node.
 */
export function dbUpdateNodePort(id: number, patch: { public_port?: number | null; note?: string | null }): boolean {
  ensureWingsSchema();
  const row = getDb().prepare("SELECT node_id, port FROM node_ports WHERE id = ?").get(id) as
    | { node_id: number; port: number }
    | undefined;
  if (row && patch.public_port !== undefined) {
    getDb()
      .prepare("UPDATE wings_servers SET public_port = ? WHERE COALESCE(node_id,1) = ? AND allocation_port = ?")
      .run(patch.public_port ?? null, row.node_id, row.port);
  }
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  if (patch.public_port !== undefined) {
    sets.push("public_port = ?");
    args.push(patch.public_port ?? null);
  }
  if (patch.note !== undefined) {
    sets.push("note = ?");
    args.push(patch.note ?? null);
  }
  if (!sets.length) return false;
  args.push(id);
  return Number(getDb().prepare(`UPDATE node_ports SET ${sets.join(", ")} WHERE id = ?`).run(...args).changes) > 0;
}

/** Alokasi hanya boleh dihapus kalau tidak sedang dipakai server. */
export function dbDeleteNodePort(id: number): { ok: boolean; reason?: string } {
  ensureWingsSchema();
  const r = getDb().prepare("SELECT server_uuid FROM node_ports WHERE id = ?").get(id) as { server_uuid: string | null } | undefined;
  if (!r) return { ok: false, reason: "alokasi tidak ada" };
  if (r.server_uuid) return { ok: false, reason: "port sedang dipakai server — lepaskan dulu" };
  getDb().prepare("DELETE FROM node_ports WHERE id = ?").run(id);
  return { ok: true };
}

/** Ikat alokasi ke server (saat server dibuat) / lepas (saat server dihapus). */
export function dbBindNodePort(nodeId: number, port: number, serverUuid: string | null): void {
  ensureWingsSchema();
  getDb().prepare("UPDATE node_ports SET server_uuid = ? WHERE node_id = ? AND port = ?").run(serverUuid, nodeId, port);
}

/**
 * Subdomain otomatis dari nama server: `survival-2` → `survival-2`,
 * ditambah akhiran angka bila label itu sudah dipakai di node yang sama.
 * Kosong = node belum punya domain dasar (server hanya host:port).
 */
export function dbNextServerDomain(nodeId: number | null | undefined, name: string): string | null {
  const base = getNodeDomain(nodeId);
  if (!base) return null;
  const slug =
    name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "server";
  const nid = nodeId ?? dbLocalNode()?.id ?? 1;
  const used = new Set(
    (getDb().prepare("SELECT domain FROM wings_servers WHERE COALESCE(node_id,1) = ? AND domain IS NOT NULL").all(nid) as Array<{ domain: string }>).map(
      (r) => r.domain.toLowerCase().split(".")[0],
    ),
  );
  let label = slug;
  for (let i = 2; used.has(label); i++) label = `${slug}-${i}`.slice(0, 40);
  return label;
}

export function serverHostname(
  srv: Pick<WingsServer, "domain" | "node_id">,
  nodeDomain?: string,
): string | null {
  const label = (srv.domain ?? "").trim().toLowerCase();
  if (!label) return null;
  if (label.includes(".")) return label;
  const base = nodeDomain ?? getNodeDomain(srv.node_id);
  return base ? `${label}.${base}` : null;
}

/**
 * Alamat yang diketik pemain. Di balik NAT, port publik ≠ port yang di-bind
 * Wings, jadi tampilkan public_port lebih dulu dan sebut port internal sebagai
 * keterangan admin.
 */
export function serverAddress(
  srv: Pick<WingsServer, "domain" | "allocation_port" | "public_port" | "node_id">,
  opts: { nodeDomain?: string; publicHost?: string } = {},
): { hostname: string | null; host: string; port: number; internalPort: number; domainPort: number | null } {
  const nodeDomain = opts.nodeDomain ?? getNodeDomain(srv.node_id);
  const publicHost = opts.publicHost ?? getNodePublicHost(srv.node_id);
  const hostname = serverHostname(srv, nodeDomain);
  const internalPort = srv.allocation_port;
  const port = srv.public_port ?? internalPort;
  // Port yang harus ditulis di record SRV: tanpa NAT itu port internal,
  // dengan NAT itu port publik.
  return { hostname, host: hostname ?? (publicHost || "0.0.0.0"), port, internalPort, domainPort: port };
}

// ---------- eggs ----------

type EggRow = { id: number; uuid: string; name: string; data: string; nest_id: number | null };

function rowToEgg(r: EggRow): EggRecord {
  return { id: r.id, uuid: r.uuid, name: r.name, nest_id: r.nest_id ?? null, json: JSON.parse(r.data) as Egg };
}

export function dbListEggs(nestId?: number | null): EggRecord[] {
  ensureWingsSchema();
  const rows = (
    nestId === undefined
      ? getDb().prepare("SELECT * FROM eggs ORDER BY name").all()
      : nestId === null
        ? getDb().prepare("SELECT * FROM eggs WHERE nest_id IS NULL ORDER BY name").all()
        : getDb().prepare("SELECT * FROM eggs WHERE nest_id = ? ORDER BY name").all(nestId)
  ) as EggRow[];
  return rows.map(rowToEgg);
}

export function dbGetEgg(id: number): EggRecord | null {
  ensureWingsSchema();
  const r = getDb().prepare("SELECT * FROM eggs WHERE id = ?").get(id) as EggRow | undefined;
  return r ? rowToEgg(r) : null;
}

/** Impor egg JSON (format Pterodactyl PTDL_v2). Mengembalikan id egg. */
export function dbInsertEgg(json: Egg, nestId: number | null = null): number {
  ensureWingsSchema();
  const name = json.name ?? "Tanpa nama";
  // Impor diulang (seed, klik dua kali) tidak boleh menggandakan egg: nama sama
  // di nest yang sama dianggap egg yang sama dan dipakai ulang.
  const dup = getDb()
    .prepare("SELECT id FROM eggs WHERE lower(name) = lower(?) AND IFNULL(nest_id, 0) = ?")
    .get(name, nestId ?? 0) as { id: number } | undefined;
  if (dup) return dup.id;
  const uuid = randomUUID();
  const now = new Date().toISOString();
  const info = getDb()
    .prepare("INSERT INTO eggs(uuid,name,data,nest_id,description,created_at) VALUES(?,?,?,?,?,?)")
    .run(uuid, name, JSON.stringify(json), nestId, json.description ?? null, now);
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
  node_id?: number | null;
  domain?: string | null;
  owner_id?: number | null;
  extra_ports: string;
  env_json: string;
  suspended: number;
  install_status: string | null;
  installed_at: string | null;
  skip_install: number;
  provision_status?: string | null;
  provision_error?: string | null;
  geyser?: number;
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
    node_id: r.node_id ?? null,
    domain: r.domain ?? null,
    owner_id: r.owner_id ?? null,
    extra_ports: JSON.parse(r.extra_ports || "[]") as number[],
    env: JSON.parse(r.env_json || "{}") as Record<string, string>,
    image: r.image,
    startup: r.startup,
    status: r.install_status,
    installed_at: r.installed_at ?? null,
    skip_install: r.skip_install === 1,
    provision_status: r.provision_status ?? null,
    provision_error: r.provision_error ?? null,
    geyser: r.geyser === 1,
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
  /** Kosong = ambil alokasi bebas pertama dari kolam port node. */
  allocation_port?: number;
  /** Node yang menjalankan server ini; kosong = node lokal (id 1). */
  node_id?: number | null;
  /** Port publik (NAT). Kosong = sama dengan allocation_port. */
  public_port?: number | null;
  /** Label subdomain. Kosong = dibuat otomatis dari name (dbNextServerDomain). */
  domain?: string | null;
  owner_id?: number | null;
  extra_ports?: number[];
  env?: Record<string, string>;
  suspended?: boolean;
  /** true = lewati install script egg; dipakai migrasi data server lama. */
  skip_install?: boolean;
  /** true = pasang Geyser + Floodgate (Bedrock/HP bisa masuk). */
  geyser?: boolean;
};

export function dbInsertWingsServer(input: NewWingsServer): string {
  ensureWingsSchema();
  const uuid = randomUUID();
  const now = new Date().toISOString();
  // Port dan subdomain tidak diketik tangan: diambil dari pengaturan node.
  const nodeId = input.node_id ?? dbDefaultNodeId();
  // Port selalu berasal dari kolam alokasi node (satu port satu entri). Port
  // publik NAT ikut dibawa alokasi itu.
  let publicPort = input.public_port ?? null;
  let port = input.allocation_port && input.allocation_port > 0 ? input.allocation_port : 0;
  if (!port) {
    const free = dbTakeFreePort(nodeId);
    if (!free) throw new Error(`kolam port node ${nodeId} kosong — tambahkan alokasi di tab Node`);
    port = free.port;
    publicPort = publicPort ?? free.public_port;
  } else {
    const slot = dbListNodePorts(nodeId).find((p) => p.port === port);
    if (!slot) throw new Error(`port ${port} tidak ada di kolam node ini`);
    if (slot.server_uuid) throw new Error(`port ${port} sudah dipakai server lain di node ini`);
    publicPort = publicPort ?? slot.public_port;
  }
  // Slot kedua: satu server boleh memegang 2 port (Java di port utama,
  // Bedrock/Geyser di port sendiri). Diambil dari kolam yang sama dan langsung
  // diikat ke server ini supaya tidak diberikan ke server lain. Kalau kolam
  // tinggal satu slot, server tetap dibuat dengan satu port saja.
  const extraPorts = [...(input.extra_ports ?? [])];
  if (!extraPorts.length) {
    // dbTakeFreePort masih memulangkan `port` (belum diikat), jadi cari slot
    // lain langsung: satu server = Java di port utama + Bedrock di slot kedua.
    const free2 = getDb()
      .prepare("SELECT port FROM node_ports WHERE node_id = ? AND server_uuid IS NULL AND port <> ? ORDER BY port LIMIT 1")
      .get(nodeId, port) as { port: number } | undefined;
    if (free2) extraPorts.push(free2.port);
  }
  const domain = input.domain?.trim().toLowerCase() || dbNextServerDomain(nodeId, input.name);
  getDb()
    .prepare(
      `INSERT INTO wings_servers(uuid,server_id,egg_id,name,description,image,startup,memory_mb,swap_mb,disk_mb,cpu_percent,io_weight,allocation_ip,allocation_port,node_id,public_port,domain,owner_id,extra_ports,env_json,suspended,skip_install,geyser,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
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
      port,
      nodeId,
      publicPort,
      domain,
      input.owner_id ?? null,
      JSON.stringify(extraPorts),
      JSON.stringify(input.env ?? {}),
      input.suspended ? 1 : 0,
      input.skip_install ? 1 : 0,
      input.geyser ? 1 : 0,
      now,
    );
  dbBindNodePort(nodeId, port, uuid);
  for (const p2 of extraPorts) dbBindNodePort(nodeId, p2, uuid);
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

/** Tulis status provisioning; error dikosongkan bila status bukan failed. */
export function dbSetProvision(uuid: string, status: string | null, error: string | null = null): void {
  ensureWingsSchema();
  getDb()
    .prepare("UPDATE wings_servers SET provision_status = ?, provision_error = ? WHERE uuid = ?")
    .run(status, status === "failed" ? (error ?? "gagal").slice(0, 600) : null, uuid);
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
  node_id?: number | null;
  domain?: string | null;
  owner_id?: number | null;
  suspended?: boolean;
  env?: Record<string, string>;
  /** Alokasi tambahan (di luar port utama) — dipetakan Wings sebagai mappings. */
  extra_ports?: number[];
  /** true = lewati install script egg pada start berikutnya (dipakai migrasi). */
  skip_install?: boolean;
  provision_status?: string | null;
  provision_error?: string | null;
  geyser?: boolean;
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
  if (patch.node_id !== undefined) put("node_id", patch.node_id);
  if (patch.domain !== undefined) put("domain", patch.domain);
  if (patch.owner_id !== undefined) put("owner_id", patch.owner_id);
  if (patch.suspended !== undefined) put("suspended", patch.suspended ? 1 : 0);
  if (patch.skip_install !== undefined) put("skip_install", patch.skip_install ? 1 : 0);
  if (patch.provision_status !== undefined) put("provision_status", patch.provision_status);
  if (patch.provision_error !== undefined) put("provision_error", patch.provision_error);
  if (patch.geyser !== undefined) put("geyser", patch.geyser ? 1 : 0);
  if (patch.env !== undefined) put("env_json", JSON.stringify(patch.env));
  if (patch.extra_ports !== undefined) put("extra_ports", JSON.stringify(patch.extra_ports));
  if (sets.length === 0) return false;
  args.push(uuid);
  const info = getDb().prepare(`UPDATE wings_servers SET ${sets.join(", ")} WHERE uuid = ?`).run(...args);
  return (info as { changes: number }).changes > 0;
}

export function dbDeleteWingsServer(uuid: string): boolean {
  ensureWingsSchema();
  const info = getDb().prepare("DELETE FROM wings_servers WHERE uuid = ?").run(uuid);
  if (Number(info.changes) > 0) getDb().prepare("UPDATE node_ports SET server_uuid = NULL WHERE server_uuid = ?").run(uuid);
  return Number(info.changes) > 0;
}
