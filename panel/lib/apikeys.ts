// API key klien (ala Pterodactyl): satu kunci per server untuk mengendalikan
// server dari luar panel. Kunci disimpan sebagai sha256 — nilai mentah hanya
// ditampilkan sekali saat dibuat.

import { createHash, randomBytes } from "node:crypto";
import { getDb } from "./db";

let ensured = false;
export function ensureApiKeySchema(): void {
  if (ensured) return;
  ensured = true;
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS api_keys (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL,
      server_uuid  TEXT,
      name         TEXT NOT NULL,
      prefix       TEXT NOT NULL,
      key_hash     TEXT NOT NULL UNIQUE,
      scopes       TEXT NOT NULL DEFAULT 'read',
      created_at   TEXT NOT NULL,
      last_used_at TEXT,
      revoked_at   TEXT
    );
  `);
}

export const API_SCOPES = ["read", "control", "console"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export type ApiKeyRow = {
  id: number;
  user_id: number;
  server_uuid: string | null;
  name: string;
  prefix: string;
  scopes: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

export function listApiKeys(userId: number, serverUuid: string): ApiKeyRow[] {
  ensureApiKeySchema();
  return getDb()
    .prepare(
      "SELECT id,user_id,server_uuid,name,prefix,scopes,created_at,last_used_at,revoked_at FROM api_keys WHERE user_id = ? AND server_uuid = ? AND revoked_at IS NULL ORDER BY id DESC",
    )
    .all(userId, serverUuid) as ApiKeyRow[];
}

export function createApiKey(
  userId: number,
  serverUuid: string,
  name: string,
  scopes: string[],
): { key: string; row: ApiKeyRow } {
  ensureApiKeySchema();
  const allowed = new Set<string>(API_SCOPES);
  const clean = [...new Set(scopes.filter((s) => allowed.has(s)))];
  if (!clean.includes("read")) clean.unshift("read");
  const raw = "ms_" + randomBytes(24).toString("hex");
  const now = new Date().toISOString();
  const info = getDb()
    .prepare(
      "INSERT INTO api_keys (user_id, server_uuid, name, prefix, key_hash, scopes, created_at) VALUES (?,?,?,?,?,?,?)",
    )
    .run(userId, serverUuid, name.trim().slice(0, 60) || "api key", raw.slice(0, 10), hashKey(raw), clean.join(","), now);
  const row = getDb()
    .prepare("SELECT id,user_id,server_uuid,name,prefix,scopes,created_at,last_used_at,revoked_at FROM api_keys WHERE id = ?")
    .get(Number(info.lastInsertRowid)) as ApiKeyRow;
  return { key: raw, row };
}

export function revokeApiKey(userId: number, id: number): boolean {
  ensureApiKeySchema();
  const info = getDb()
    .prepare("UPDATE api_keys SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL")
    .run(new Date().toISOString(), id, userId);
  return Number(info.changes) > 0;
}

export type ApiKeyAuth = { ok: true; key: ApiKeyRow; scopes: string[] } | { ok: false; error: string; status: number };

/** Validasi header `Authorization: Bearer <key>` (atau `X-API-Key`). */
export function authenticateApiKey(header: string | null, xApiKey: string | null): ApiKeyAuth {
  ensureApiKeySchema();
  const raw = header?.startsWith("Bearer ") ? header.slice(7).trim() : (xApiKey ?? "").trim();
  if (!raw) return { ok: false, error: "API key wajib (Authorization: Bearer <key>)", status: 401 };
  const row = getDb().prepare("SELECT * FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL").get(hashKey(raw)) as
    | (ApiKeyRow & { key_hash: string })
    | undefined;
  if (!row) return { ok: false, error: "API key tidak sah atau sudah dicabut", status: 401 };
  getDb().prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").run(new Date().toISOString(), row.id);
  return { ok: true, key: row, scopes: row.scopes.split(",").filter(Boolean) };
}
