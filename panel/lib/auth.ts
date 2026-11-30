// Identitas untuk panel. Tanpa dependensi: scrypt (password) + token opaque di DB.
//
// Kenapa token opaque, bukan JWT/HMAC: panel ini akan dipakai orang lain, jadi sesi
// harus bisa DICABUT per perangkat ("akhiri semua sesi", akun kena hack). JWT
// bertanda tangan tidak bisa dicabut tanpa daftar hitam — yang akhirnya sama saja
// dengan tabel sessions, tapi lebih ribet. Token mentah hanya ada di cookie;
// DB menyimpan sha256-nya.
//
// MC_AUTH=1 yang menyalakan gerbang. Tanpa env itu, panel berperilaku seperti sebelumnya.

import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { dbCreateSession, dbDeleteSession, dbDeleteUserSessions, dbListGrants, dbServerOwnerId, dbSessionUser, dbVisibleServerIds } from "./db";

export type Role = "owner" | "member";
export type Session = { uid: number; username: string; name: string; role: Role };

export const COOKIE = "mcm-sess";
export const TTL_MS = 30 * 24 * 3600_000;

export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 32);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, saltHex, hashHex] = stored.split("$");
  if (alg !== "scrypt" || !saltHex || !hashHex) return false;
  const got = scryptSync(pw, Buffer.from(saltHex, "hex"), 32);
  const want = Buffer.from(hashHex, "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}

export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function authEnabled(): boolean {
  return process.env.MC_AUTH === "1";
}

/** Buat sesi baru; token mentah hanya dikembalikan sekali (untuk cookie). */
export function createSession(user: Session, ua?: string | null, ip?: string | null): string {
  const token = randomBytes(32).toString("base64url");
  dbCreateSession(tokenHash(token), user.uid, ua ?? null, ip ?? null, Date.now() + TTL_MS);
  return token;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) dbDeleteSession(tokenHash(token));
  jar.set(COOKIE, "", { ...cookieOptions(), maxAge: 0 });
}

export async function currentUser(): Promise<Session | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  return dbSessionUser(tokenHash(token));
}

/** route handler: null = tidak boleh lanjut. Tanpa auth, semua dianggap owner. */
export async function requireUser(): Promise<Session | null> {
  const user = await currentUser();
  if (!authEnabled()) return user ?? { uid: 0, username: "operator", name: "Operator", role: "owner" };
  return user;
}

/** Boleh lihat/operasikan server ini? owner panel = semua, pemilik server = penuh, member = grant. */
export function canAccess(user: Session | null, serverId: string, need: "view" | "operate" = "view"): boolean {
  if (!user) return false;
  if (user.role === "owner") return true;
  if (dbServerOwnerId(serverId) === user.uid) return true;
  const grant = dbListGrants(user.uid).find((g) => g.server_id === serverId);
  if (!grant) return false;
  return need === "view" ? true : grant.role === "operator";
}

/** Pemilik panel atau pemilik sah server ini (boleh mengatur akses teman). */
export function isServerManager(user: Session | null, serverId: string): boolean {
  if (!user) return false;
  if (user.role === "owner") return true;
  return dbServerOwnerId(serverId) === user.uid;
}

/** Server yang boleh dilihat user ini; "all" untuk owner. */
export function visibleServers(user: Session | null): string[] | "all" {
  if (!user) return [];
  return dbVisibleServerIds(user.uid, user.role);
}

export function revokeAllSessions(userId: number): number {
  return dbDeleteUserSessions(userId);
}

export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: Math.floor(TTL_MS / 1000),
    // LAN masih http → wajib false. Saat sudah di balik TLS, set MC_HTTPS=1.
    secure: process.env.MC_HTTPS === "1",
  };
}
