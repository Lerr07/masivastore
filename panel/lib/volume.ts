// Akses volume server Wings.
//
// Node lokal (panel & Wings satu host): panel membaca /var/lib/pterodactyl/volumes
// langsung. Panel jalan sebagai user `mcpanel` yang masuk grup `pterodactyl`.
//
// Node remote: volume mesin itu di-mount ke /mnt/wings-node<id> lewat sshfs
// (tunnel SSH node → panel). Mount dibuat malas saat operasi pertama, karena
// tunnel bisa belum siap ketika panel start. Semua fungsi di sini menerima
// `root` = akar volume node itu, bukan hanya uuid.

import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileP = promisify(execFile);

export const VOLUME_ROOT = "/var/lib/pterodactyl/volumes";
export const MOUNT_PREFIX = "/mnt/wings-node";
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_FILE_BYTES = 8 * 1024 * 1024;

/**
 * Apakah path ini benar-benar titik mount, bukan direktori kosong biasa?
 *
 * `stat().isDirectory()` menipu: skrip mount membuat `mkdir -p /mnt/wings-node<id>`
 * sebelum sshfs jalan, jadi saat tunnel mati/sshfs belum naik direktorinya ADA
 * dan panel mengira volume sudah ter-mount → `scandir` ENOENT/EACCES di
 * `/mnt/wings-node3/<uuid>`. Sumber kebenaran hanya /proc/mounts.
 */
async function isMountpoint(p: string): Promise<boolean> {
  const mounts = await fs.readFile("/proc/mounts", "utf8").catch(() => "");
  const want = path.resolve(p);
  const mountField = (line: string) => path.resolve(line.split(" ")[1] ?? "");
  return mounts.split(String.fromCharCode(10)).some((line) => mountField(line) === want);
}

/** Akar volume untuk satu node. Lokal = path asli, remote = titik mount sshfs. */
export function volumeRootFor(nodeId: number | null | undefined, localNodeId: number): string {
  if (!nodeId || nodeId === localNodeId) return VOLUME_ROOT;
  return `${MOUNT_PREFIX}${nodeId}`;
}

export function isRemoteRoot(root: string): boolean {
  return root !== VOLUME_ROOT;
}

export function volumeDir(uuid: string, root: string = VOLUME_ROOT): string {
  if (!UUID_RE.test(uuid)) throw new Error("uuid tidak sah");
  return path.join(root, uuid);
}

/**
 * Pastikan akar volume node remote benar-benar ter-mount.
 *
 * Mount dibuat skrip root `wings-volume-mount <id> mount <ssh_port>` yang
 * dipanggil panel lewat sudo NOPASSWD. Pesan gagal harus menyebut sebab yang
 * bisa ditindak (port SSH belum diisi / tunnel mati), bukan ENOENT samar.
 */
export async function ensureVolumeRoot(root: string, nodeId: number, sshPort: number | null): Promise<void> {
  if (!isRemoteRoot(root)) return;
  if (await isMountpoint(root)) return;
  if (!sshPort) {
    throw new Error(
      `volume node ${nodeId} belum ter-mount dan port SSH node belum diisi — isi "Port SSH (sshfs)" di tab Resource node itu`,
    );
  }
  await execFileP("sudo", ["-n", "/usr/local/bin/wings-volume-mount", String(nodeId), "mount", String(sshPort)], {
    timeout: 120_000,
  }).catch((e: NodeJS.ErrnoException & { stderr?: string }) => {
    throw new Error(`gagal mount volume node ${nodeId}: ${String(e.stderr ?? e.message).trim().slice(0, 300)}`);
  });
  if (!(await isMountpoint(root))) {
    throw new Error(`volume node ${nodeId} tetap tidak ter-mount setelah percobaan mount`);
  }
}

/**
 * Pastikan panel bisa menulis ke volume.
 *
 * Wings membuat volume baru dengan mode 2755 — grup hanya baca — jadi tulisan
 * pertama dari panel gagal (EACCES / zip exit 12). Untuk node lokal skrip sudo
 * memperbaiki izinnya sekali. Volume node remote sudah datang sebagai mount
 * milik panel (uid/gid dipaksa saat mount), jadi tidak perlu fixperms.
 */
const fixedPerms = new Set<string>();
export async function ensureWritable(uuid: string, root: string = VOLUME_ROOT): Promise<void> {
  const vol = volumeDir(uuid, root);
  const ok = () =>
    fs
      .access(vol, fs.constants.W_OK | fs.constants.X_OK)
      .then(() => true)
      .catch(() => false);
  if (await ok()) return;
  if (fixedPerms.has(uuid)) return;
  // Berlaku untuk lokal MAUPUN remote: node remote diakses lewat sshfs sebagai
  // user `pterodactyl`, jadi chmod lewat mount hanya berhasil kalau pemilik
  // volume sudah pterodactyl. Selama Wings belum chown (jendela setelah
  // installed_at) kegagalan ditangani retry di withWritable.
  await runVolume(volumeArgs(root, ["fixperms", uuid])).catch(() => undefined);
  if (await ok()) fixedPerms.add(uuid);
}

/** Jalankan operasi tulis, pastikan izin lebih dulu. */
export async function withWritable<T>(uuid: string, fn: () => Promise<T>, root: string = VOLUME_ROOT): Promise<T> {
  await ensureWritable(uuid, root);
  // Wings memanggil callback `installed_at` SEBELUM chown volume ke user container
  // (pterodactyl). Di jendela itu sshfs membalas EACCES (SFTP PERMISSION_DENIED)
  // walau mount sehat — tunggu chown selesai, jangan gagalkan provisioning.
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EACCES" || i >= 8) throw e;
      await new Promise((r) => setTimeout(r, 2000));
      await ensureWritable(uuid, root);
    }
  }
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

/** `--root` hanya ditambahkan untuk node remote; node lokal memakai default skrip. */
function volumeArgs(root: string, args: string[]): string[] {
  return isRemoteRoot(root) ? [...args, "--root", root] : args;
}

async function runVolume(args: string[]): Promise<string> {
  const { stdout } = await execFileP("sudo", ["-n", "/usr/local/bin/pterodactyl-volume", ...args], {
    timeout: 10 * 60_000,
  });
  return String(stdout).trim();
}

async function runVolumeRead(args: string[]): Promise<Buffer> {
  const { stdout } = await execFileP(
    "sudo",
    ["-n", "/usr/local/bin/pterodactyl-volume", ...args],
    { timeout: 10 * 60_000, maxBuffer: 2 * 1024 * 1024 * 1024, encoding: "buffer" },
  );
  return Buffer.from(stdout);
}

export type BackupItem = { name: string; file: string; bytes: number; created: string };

export async function listBackups(uuid: string, root: string = VOLUME_ROOT): Promise<BackupItem[]> {
  const out = await runVolume(volumeArgs(root, ["list", uuid]));
  if (!out) return [];
  return out.split("\n").map((line) => {
    const [file, size, created] = line.split(" ");
    return { name: file.replace(/\.tar\.gz$/, ""), file, bytes: Number(size) || 0, created: created ?? "" };
  });
}

export async function createBackup(uuid: string, name?: string, root: string = VOLUME_ROOT): Promise<string> {
  const out = await runVolume(volumeArgs(root, ["backup", uuid, ...(name ? [name] : [])]));
  return out.split("\n")[0];
}

export async function restoreBackup(uuid: string, file: string, root: string = VOLUME_ROOT): Promise<void> {
  await runVolume(volumeArgs(root, ["restore", uuid, file]));
}

export async function deleteBackup(uuid: string, file: string, root: string = VOLUME_ROOT): Promise<void> {
  await runVolume(volumeArgs(root, ["delete", uuid, file]));
}

/** Baca satu file backup jadi Buffer (untuk tombol Unduh). */
export async function readBackup(uuid: string, file: string, root: string = VOLUME_ROOT): Promise<Buffer> {
  return runVolumeRead(volumeArgs(root, ["backup-file", uuid, file]));
}

/** Ukuran total seluruh backup satu server, byte (untuk kuota). */
export async function backupUsage(uuid: string, root: string = VOLUME_ROOT): Promise<number> {
  const out = await runVolume(volumeArgs(root, ["usage", uuid]));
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
export async function zipEntries(
  uuid: string,
  rels: string[],
  out: string,
  root: string = VOLUME_ROOT,
): Promise<{ file: string; bytes: number }> {
  const vol = volumeDir(uuid, root);
  const outs = safeJoin(vol, out);
  if (!rels.length) throw new Error("tidak ada yang dipilih");
  if (!/\.zip$/i.test(out)) throw new Error("nama arsip harus berakhiran .zip");
  // Argumen diteruskan sebagai array (tanpa shell), tapi path yang diawali "-"
  // masih bisa dibaca zip sebagai opsi — tolak supaya tak bisa menyuntik flag.
  for (const r of [...rels, out]) {
    if (!r || r.startsWith("-")) throw new Error(`path tidak sah: ${r}`);
  }
  const args = ["-r", "-q", outs, ...rels];
  await withWritable(
    uuid,
    () => execFileP("zip", args, { cwd: vol, timeout: 10 * 60_000, maxBuffer: 1 << 20 }),
    root,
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
export async function unzipTo(
  uuid: string,
  rel: string,
  destRel: string,
  root: string = VOLUME_ROOT,
): Promise<{ files: number }> {
  const vol = volumeDir(uuid, root);
  const src = safeJoin(vol, rel);
  const dest = safeJoin(vol, destRel);
  if (!/\.zip$/i.test(src)) throw new Error("hanya berkas .zip yang bisa diekstrak");
  await withWritable(uuid, () => fs.mkdir(dest, { recursive: true }), root);

  const { stdout } = await execFileP("unzip", ["-Z1", src], { timeout: 60_000, maxBuffer: 16 << 20 });
  const entries = String(stdout).split("\n").filter(Boolean);
  for (const e of entries) {
    if (path.isAbsolute(e) || e.split("/").includes("..")) throw new Error(`arsip berisi path tidak sah: ${e}`);
  }
  await withWritable(
    uuid,
    () => execFileP("unzip", ["-o", "-q", src, "-d", dest], { timeout: 10 * 60_000, maxBuffer: 1 << 20 }),
    root,
  );
  return { files: entries.length };
}
