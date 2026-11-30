// Registry: sekarang SQLite (lihat lib/db.ts).
// Nama fungsi dipertahankan sama seperti versi JSON supaya route handler tidak perlu diubah.

import { dbFindHost, dbFindServer, dbListHosts, dbListServers } from "./db";
import type { HostRecord, PublicServer, ServerRecord } from "./types";

export async function listServers(): Promise<ServerRecord[]> {
  return dbListServers();
}

export async function listHosts(): Promise<HostRecord[]> {
  return dbListHosts();
}

export async function findServer(id: string): Promise<ServerRecord | null> {
  return dbFindServer(id);
}

export async function findHost(ip: string): Promise<HostRecord | null> {
  return dbFindHost(ip);
}

/**
 * Buang token sebelum keluar ke browser.
 * manager.py lama mengirim `token` apa adanya di GET /api/servers — itu bocor
 * ke setiap tab, riwayat devtools, dan screenshot. Di layer ini tidak pernah ikut.
 */
export function toPublic(srv: ServerRecord): PublicServer {
  const { token: _token, ...rest } = srv;
  return rest;
}
