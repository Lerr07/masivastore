// Akses volume server Wings langsung dari filesystem panel.
//
// Panel dan Wings tinggal di host yang sama, jadi file manager dan backup
// tidak perlu lewat Wings. Panel jalan sebagai user `mcpanel` yang sudah
// masuk grup `pterodactyl` (volume digrup-writable + setgid), jadi operasi
// baca/tulis biasa bisa. Backup/restore butuh root → skrip sudo terbatas
// /usr/local/bin/pterodactyl-volume.

import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileP = promisify(execFile);

export const VOLUME_ROOT = "/var/lib/pterodactyl/volumes";
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_FILE_BYTES = 8 * 1024 * 1024;

export function volumeDir(uuid: string): string {
  if (!UUID_RE.test(uuid)) throw new Error("uuid tidak sah");
  return path.join(VOLUME_ROOT, uuid);
}

/** Samakan path relatif terhadap volume; tolak traversal keluar volume. */
export function safeJoin(volume: string, rel: string): string {
  const cleaned = rel.replace(/^\/+/, "");
  const abs = path.resolve(volume, cleaned);
  if (abs !== volume && !abs.startsWith(volume + path.sep)) {
    throw new Error("path di luar volume server");
  }
  return abs;
}

/** Relatif dari akar volume, untuk ditampilkan ke klien. "" = akar. */
export function relFrom(volume: string, abs: string): string {
  const r = path.relative(volume, abs);
  return r ? r.split(path.sep).join("/") : "";
}

export type FileInfo = {
  name: string;
  path: string;
  directory: boolean;
  size: number;
  modified: string;
  mode: number;
};

export async function listDir(volume: string, rel: string): Promise<FileInfo[]> {
  const dir = safeJoin(volume, rel);
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const out: FileInfo[] = [];
  for (const e of entries) {
    const p = path.join(dir, e.name);
    const st = await fs.stat(p).catch(() => null);
    out.push({
      name: e.name,
      path: relFrom(volume, p),
      directory: e.isDirectory(),
      size: st ? st.size : 0,
      modified: st ? st.mtime.toISOString() : "",
      mode: st ? st.mode : 0,
    });
  }
  out.sort((a, b) => (b.directory ? 1 : 0) - (a.directory ? 1 : 0) || a.name.localeCompare(b.name));
  return out;
}

/** Baca file teks (tolak biner & file besar). */
export async function readText(volume: string, rel: string): Promise<{ content: string; size: number }> {
  const p = safeJoin(volume, rel);
  const st = await fs.stat(p);
  if (st.isDirectory()) throw new Error("ini direktori, bukan file");
  if (st.size > MAX_FILE_BYTES) throw new Error("file terlalu besar untuk diedit di sini");
  const buf = await fs.readFile(p);
  if (buf.includes(0)) throw new Error("file biner — tidak bisa diedit sebagai teks");
  return { content: buf.toString("utf8"), size: st.size };
}

// ---------- backup lewat skrip sudo ----------

async function runVolume(args: string[]): Promise<string> {
  const { stdout } = await execFileP("sudo", ["-n", "/usr/local/bin/pterodactyl-volume", ...args], {
    timeout: 10 * 60_000,
  });
  return String(stdout).trim();
}

export type BackupItem = { name: string; file: string; bytes: number; created: string };

export async function listBackups(uuid: string): Promise<BackupItem[]> {
  const out = await runVolume(["list", uuid]);
  if (!out) return [];
  return out.split("\n").map((line) => {
    const [file, size, created] = line.split(" ");
    return { name: file.replace(/\.tar\.gz$/, ""), file, bytes: Number(size) || 0, created: created ?? "" };
  });
}

export async function createBackup(uuid: string, name?: string): Promise<string> {
  const out = await runVolume(["backup", uuid, ...(name ? [name] : [])]);
  return out.split("\n")[0];
}

export async function restoreBackup(uuid: string, file: string): Promise<void> {
  await runVolume(["restore", uuid, file]);
}

export async function deleteBackup(uuid: string, file: string): Promise<void> {
  await runVolume(["delete", uuid, file]);
}
