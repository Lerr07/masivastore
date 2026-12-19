// Database per server: berkas SQLite di dalam volume server.
//
// Node di sini belum menjalankan MySQL/MariaDB (VPS panel hanya punya ~400 MB
// RAM bebas), jadi yang panel kelola adalah database SQLite nyata di
// `databases/<nama>.sqlite` — bisa dibaca plugin yang mendukung SQLite atau
// diunduh lewat File Manager.

import { promises as fs } from "node:fs";
import { getDb } from "./db";
import { dbFindWingsServer, dbGetNode, dbLocalNode } from "./wings-db";
import { ensureVolumeRoot, safeJoin, volumeDir, volumeRootFor, withWritable } from "./volume";

let ensured = false;
export function ensureDatabaseSchema(): void {
  if (ensured) return;
  ensured = true;
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS server_databases (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      server_uuid  TEXT NOT NULL,
      name         TEXT NOT NULL,
      created_at   TEXT NOT NULL,
      UNIQUE(server_uuid, name)
    );
  `);
}

export type ServerDatabase = { id: number; server_uuid: string; name: string; created_at: string };

const NAME_RE = /^[a-z][a-z0-9_]{1,31}$/;

export function listDatabases(uuid: string): ServerDatabase[] {
  ensureDatabaseSchema();
  return getDb().prepare("SELECT * FROM server_databases WHERE server_uuid = ? ORDER BY name").all(uuid) as ServerDatabase[];
}

export async function volumeFor(uuid: string): Promise<{ root: string; vol: string }> {
  const srv = dbFindWingsServer(uuid);
  if (!srv) throw new Error("server tidak ada");
  const localId = dbLocalNode()?.id ?? 1;
  const nodeId = srv.node_id ?? localId;
  const root = volumeRootFor(nodeId, localId);
  await ensureVolumeRoot(root, nodeId, nodeId === localId ? null : (dbGetNode(nodeId)?.ssh_port ?? null));
  return { root, vol: volumeDir(uuid, root) };
}

export async function createDatabase(uuid: string, rawName: string): Promise<ServerDatabase> {
  ensureDatabaseSchema();
  const name = rawName.trim().toLowerCase();
  if (!NAME_RE.test(name)) throw new Error("nama database: huruf kecil, angka, _ ; 2–32 karakter, diawali huruf");
  if (listDatabases(uuid).some((d) => d.name === name)) throw new Error(`database ${name} sudah ada`);
  const { root, vol } = await volumeFor(uuid);
  const file = safeJoin(vol, `databases/${name}.sqlite`);
  await withWritable(
    uuid,
    async () => {
      await fs.mkdir(safeJoin(vol, "databases"), { recursive: true });
      // Berkas SQLite kosong yang sah: plugin/SQLite menulis skema saat pertama dibuka.
      const exists = await fs.stat(file).then(() => true).catch(() => false);
      if (!exists) await fs.writeFile(file, "", "utf8");
    },
    root,
  );
  const now = new Date().toISOString();
  const info = getDb()
    .prepare("INSERT INTO server_databases (server_uuid, name, created_at) VALUES (?, ?, ?)")
    .run(uuid, name, now);
  return { id: Number(info.lastInsertRowid), server_uuid: uuid, name, created_at: now };
}

export async function deleteDatabase(uuid: string, id: number): Promise<boolean> {
  ensureDatabaseSchema();
  const row = getDb()
    .prepare("SELECT * FROM server_databases WHERE id = ? AND server_uuid = ?")
    .get(id, uuid) as ServerDatabase | undefined;
  if (!row) return false;
  const { root, vol } = await volumeFor(uuid);
  await withWritable(uuid, () => fs.rm(safeJoin(vol, `databases/${row.name}.sqlite`), { force: true }), root).catch(() => undefined);
  getDb().prepare("DELETE FROM server_databases WHERE id = ?").run(id);
  return true;
}
