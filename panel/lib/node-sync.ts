// Sinkronisasi berkas milik panel yang dibaca proses root:
//  - data/wings-nodes.json → oleh /usr/local/bin/wings-nginx-sync (snippet nginx
//    berisi `location /wings-node<id>/` untuk node di balik proxy panel)
//  - mount sshfs volume node remote → /usr/local/bin/wings-volume-mount
//
// Panel tidak menulis /etc/nginx sendiri; ia hanya menaruh JSON di data dir dan
// memanggil helper root lewat sudo NOPASSWD. Semua kegagalan sinkronisasi di-
// kembalikan ke pemanggil tapi tidak boleh menggagalkan operasi utama (mis.
// penambahan node tetap berhasil walau nginx belum reload).

import { promises as fs } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { dbListNodes } from "./wings-db";

const execFileP = promisify(execFile);

function dataDir(): string {
  return process.env.MC_DATA_DIR ?? path.join(process.cwd(), "data");
}

/** Node yang diakses browser lewat nginx panel (behind_proxy) masuk snippet. */
export async function syncNodeProxy(): Promise<string | null> {
  const rows = dbListNodes()
    .filter((n) => n.behind_proxy === 1)
    .map((n) => ({ id: n.id, daemon_port: n.daemon_port }));
  if (!rows.length) return null;
  try {
    await fs.mkdir(dataDir(), { recursive: true });
    await fs.writeFile(path.join(dataDir(), "wings-nodes.json"), JSON.stringify(rows), "utf8");
    const { stdout } = await execFileP("sudo", ["-n", "/usr/local/bin/wings-nginx-sync"], { timeout: 30_000 });
    return String(stdout).trim();
  } catch (e) {
    return `sinkron proxy gagal: ${(e as Error).message.slice(0, 200)}`;
  }
}

/** Daftar node yang punya ssh_port, dibaca wings-mount-all saat boot. */
async function writeMountList(): Promise<void> {
  const rows = dbListNodes()
    .filter((n) => n.ssh_port && n.ssh_port > 0)
    .map((n) => ({ id: n.id, ssh_port: n.ssh_port }));
  await fs.mkdir(dataDir(), { recursive: true });
  await fs.writeFile(path.join(dataDir(), "wings-mounts.json"), JSON.stringify(rows), "utf8");
}

/** Mount volume node remote (idempotent — mount yang sudah ada dilewati). */
export async function mountNodeVolume(nodeId: number, sshPort: number | null): Promise<string | null> {
  if (!sshPort) return null;
  await writeMountList().catch(() => {});
  try {
    const { stdout } = await execFileP(
      "sudo",
      ["-n", "/usr/local/bin/wings-volume-mount", String(nodeId), "mount", String(sshPort)],
      { timeout: 120_000 },
    );
    return String(stdout).trim();
  } catch (e) {
    return `mount volume node ${nodeId} gagal: ${(e as Error).message.slice(0, 200)}`;
  }
}
