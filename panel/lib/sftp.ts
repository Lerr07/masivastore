// Kredensial SFTP — sisi panel dari kontrak Wings.
//
// Wings tidak menyimpan user SFTP sendiri: setiap login SSH ia teruskan ke panel
// lewat `POST /api/remote/sftp/auth` dengan {type, username, password, ip}.
// Format username dipaksa Wings: `<apa-saja>.<8 karakter>` (regex
// `^(?i)(.+)\.[a-z0-9]{8}$` di sftp/server.go), dan Pterodactyl memakai
// `<username>.<uuid server 8 awal>`. Di sini sama: segmen terakhir harus cocok
// dengan 8 huruf pertama uuid server, dan password-nya password panel pemilik
// server itu (bukan token). Akun yang lahir dari Supabase tidak punya password
// lokal, jadi tidak bisa SFTP — itu dilaporkan apa adanya, bukan ditebak.

import { dbListWingsServers } from "./wings-db";
import { dbListGrants, dbUserByEmail, dbUserByUsername } from "./db";
import { verifyPassword } from "./auth";

export type SftpAuthResult =
  | { ok: true; server: string; user: string; permissions: string[] }
  | { ok: false; detail: string };

/** 8 karakter pertama uuid tanpa tanda hubung — pembeda server di username. */
export function sftpSuffix(uuid: string): string {
  return uuid.replace(/-/g, "").slice(0, 8).toLowerCase();
}

/** Username yang harus diketik klien di FileZilla/WinSCP. */
export function sftpUsername(user: string, uuid: string): string {
  return `${user}.${sftpSuffix(uuid)}`;
}

/** Password SFTP tidak pernah disimpan terpisah: yang dipakai password panel. */
export const SFTP_PASSWORD_HINT = "pakai password akun panel Anda";

/** Izin Wings: `*` = semua; kalau tidak, daftar izin per-aksi file. */
const FILE_PERMS = ["file.read", "file.read-content", "file.create", "file.update", "file.delete"];
const READ_ONLY_PERMS = ["file.read", "file.read-content"];

function permissionsFor(grant: "operator" | "viewer" | null): string[] {
  if (grant === "operator") return FILE_PERMS;
  if (grant === "viewer") return READ_ONLY_PERMS;
  return [];
}

/**
 * Verifikasi satu percobaan login SFTP.
 * `username` boleh `<user>.<uuid8>` atau `<email>.<uuid8>`.
 */
export function authenticateSftp(username: string, password: string): SftpAuthResult {
  const raw = String(username ?? "").trim();
  const cut = raw.lastIndexOf(".");
  if (cut <= 0) return { ok: false, detail: "format username harus <user>.<8 karakter uuid>" };
  const who = raw.slice(0, cut);
  const suffix = raw.slice(cut + 1).toLowerCase();
  if (!/^[a-z0-9]{8}$/.test(suffix)) return { ok: false, detail: "akhiran uuid tidak sah" };

  const srv = dbListWingsServers().find((s) => sftpSuffix(s.uuid) === suffix);
  if (!srv) return { ok: false, detail: "server tidak ditemukan untuk akhiran itu" };

  const user = who.includes("@") ? dbUserByEmail(who) : dbUserByUsername(who);
  if (!user) return { ok: false, detail: "akun panel tidak ditemukan" };
  if (!user.pass_hash.startsWith("scrypt$")) {
    return { ok: false, detail: "akun ini masuk lewat Supabase/Google — SFTP butuh akun berpassword di panel" };
  }
  if (!verifyPassword(password, user.pass_hash)) return { ok: false, detail: "password salah" };

  const grant = dbListGrants(user.id).find((g) => g.server_id === srv.uuid)?.role ?? null;
  const owns = srv.owner_id != null && srv.owner_id === user.id;
  if (!owns && user.role === "member" && grant === null) {
    return { ok: false, detail: "akun ini tidak punya akses ke server itu" };
  }
  // Admin panel dan pemilik server mendapat `*`; grant mengikuti perannya.
  const perms = user.role === "owner" || owns ? ["*"] : permissionsFor(grant);
  if (perms.length === 0) return { ok: false, detail: "akun ini tidak punya akses ke server itu" };

  return { ok: true, server: srv.uuid, user: raw, permissions: perms };
}

/** Alamat SFTP yang ditampilkan ke klien (host publik node + port node). */
export function sftpEndpoint(publicHost: string, port: number) {
  return { host: publicHost || "—", port };
}
