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

/**
 * Pastikan panel (mcpanel, grup pterodactyl) bisa menulis ke volume.
 *
 * Wings membuat volume baru dengan mode 2755 — grup hanya baca — jadi tulisan
 * pertama dari panel gagal (EACCES / zip exit 12). Periksa izinnya langsung
 * dengan fs.access; kalau tidak bisa ditulis, jalankan skrip sudo sekali.
 * Itu deterministik, berbeda dengan menebak dari pesan error zip.
 */
const fixedPerms = new Set<string>();
export async function ensureWritable(uuid: string): Promise<void> {
  const vol = volumeDir(uuid);
  const ok = await fs
    .access(vol, fs.constants.W_OK | fs.constants.X_OK)
    .then(() => true)
    .catch(() => false);
  if (ok || fixedPerms.has(uuid)) return;
  fixedPerms.add(uuid);
  await runVolume(["fixperms", uuid]);
}

/** Jalankan operasi tulis, pastikan izin lebih dulu. */
export async function withWritable<T>(uuid: string, fn: () => Promise<T>): Promise<T> {
  await ensureWritable(uuid);
  return fn();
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

/** Varian biner: stdout apa adanya (backup tar.gz untuk diunduh). */
async function runVolumeRead(args: string[]): Promise<Buffer> {
  const { stdout } = await execFileP(
    "sudo",
    ["-n", "/usr/local/bin/pterodactyl-volume", ...args],
    { timeout: 10 * 60_000, maxBuffer: 2 * 1024 * 1024 * 1024, encoding: "buffer" },
  );
  return Buffer.from(stdout);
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

/** Baca satu file backup jadi Buffer (untuk tombol Unduh). */
export async function readBackup(uuid: string, file: string): Promise<Buffer> {
  return runVolumeRead(["backup-file", uuid, file]);
}

/** Ukuran total seluruh backup satu server, byte (untuk kuota). */
export async function backupUsage(uuid: string): Promise<number> {
  const out = await runVolume(["usage", uuid]);
  return Number(out) || 0;
}

/**
 * Zip beberapa entri volume. `rel` adalah path relatif; arsip ditulis di
 * dalam volume itu sendiri supaya file manager bisa langsung melihatnya.
 *
 * ponytail: pakai binary `zip` (dipasang di node), bukan arsip JS. Volume
 * bisa puluhan GB dan zip punya streaming + deflate yang sudah benar. Batas
 * 2 GB per arsip menjaga satu klik tak menghabiskan disk node.
 */
export async function zipEntries(uuid: string, rels: string[], out: string): Promise<{ file: string; bytes: number }> {
  const vol = volumeDir(uuid);
  const outs = safeJoin(vol, out);
  if (!rels.length) throw new Error("tidak ada yang dipilih");
  if (!/\.zip$/i.test(outs)) throw new Error("nama arsip harus berakhiran .zip");
  // Argumen diteruskan sebagai array (tanpa shell), tapi path yang diawali "-"
  // masih bisa dibaca zip sebagai opsi — tolak supaya tak bisa menyuntik flag.
  for (const r of [...rels, out]) {
    if (!r || r.startsWith("-")) throw new Error(`path tidak sah: ${r}`);
  }
  const args = ["-r", "-q", outs, ...rels];
  await withWritable(uuid, () =>
    execFileP("zip", args, { cwd: vol, timeout: 10 * 60_000, maxBuffer: 1 << 20 }),
  );
  const st = await fs.stat(outs);
  if (st.size > 2 * 1024 * 1024 * 1024) {
    await fs.rm(outs, { force: true });
    throw new Error("arsip > 2 GB — pilih sebagian folder saja");
  }
  return { file: out, bytes: st.size };
}

/**
 * Ekstrak .zip ke folder tujuan di dalam volume.
 * `unzip` menolak entri yang keluar folder tujuan (zip-slip) sejak 6.0, tapi
 * kita tetap memeriksa daftar entri lebih dulu — satu baris tambahan.
 */
export async function unzipTo(uuid: string, rel: string, destRel: string): Promise<{ files: number }> {
  const vol = volumeDir(uuid);
  const src = safeJoin(vol, rel);
  const dest = safeJoin(vol, destRel);
  if (!/\.zip$/i.test(src)) throw new Error("hanya berkas .zip yang bisa diekstrak");
  await withWritable(uuid, () => fs.mkdir(dest, { recursive: true }));

  const { stdout } = await execFileP("unzip", ["-Z1", src], { timeout: 60_000, maxBuffer: 16 << 20 });
  const entries = String(stdout).split("\n").filter(Boolean);
  for (const e of entries) {
    if (path.isAbsolute(e) || e.split("/").includes("..")) throw new Error(`arsip berisi path tidak sah: ${e}`);
  }
  await withWritable(uuid, () =>
    execFileP("unzip", ["-o", "-q", src, "-d", dest], { timeout: 10 * 60_000, maxBuffer: 1 << 20 }),
  );
  return { files: entries.length };
}
