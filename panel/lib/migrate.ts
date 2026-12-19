// Migrasi server antar node Wings.
//
// Urutan yang dipakai (jangan diubah tanpa alasan):
//   1. matikan server   — menyalin volume yang hidup = dunia korup
//   2. salin volume     — rsync sebagai root lewat helper `pterodactyl-volume migrate-copy`
//   3. tukar catatan    — node_id + port kolam node tujuan, lepas port node asal
//   4. daftar di tujuan — Wings menarik config dari panel
//   5. hapus di asal    — container + volume lama
//
// Yang tidak ikut pindah: backup tar di /var/backups/pterodactyl (tetap di
// panel), dan domain dasar node (subdomain server hanya label; kalau node
// tujuan punya domain lain, alamat yang diketik pemain ikut berubah).
//
// Kecepatan: node remote dijangkau lewat sshfs (~100 KB/s pada tunnel NAT di
// sini), jadi volume 300 MB bisa >1 jam. Karena itu pemanggilnya job latar
// (tabel jobs) dan progres dibaca dari berkas persen yang ditulis helper —
// satu request HTTP panjang akan dipotong proxy/timeout sebelum selesai.

import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import { promisify } from "node:util";
import { audit } from "./db";
import {
  dbBindNodePort,
  dbFindWingsServer,
  dbGetNode,
  dbLocalNode,
  dbTakeFreePort,
  dbUpdateWingsServer,
} from "./wings-db";
import { ensureVolumeRoot, volumeRootFor } from "./volume";
import {
  wingsCreateServer,
  wingsDeleteServer,
  wingsPower,
  wingsServerState,
  wingsSyncServer,
} from "./wings-client";

const execFileP = promisify(execFile);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type MigrateResult = {
  ok: true;
  from: number;
  to: number;
  port: number;
  public_port: number | null;
};

export type MigrateProgress = (phase: string, pct: number) => void;

/** Persen salinan terakhir dari helper (0 bila belum ada). */
async function readPct(uuid: string): Promise<number> {
  const raw = await fs.readFile(`/run/wings-migrate-${uuid}.pct`, "utf8").catch(() => "");
  const n = Number(raw.trim());
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
}

/** Hentikan server dan tunggu benar-benar mati (maks ~30 detik). */
async function stopAndWait(nodeId: number, uuid: string): Promise<void> {
  const st = await wingsServerState(nodeId, uuid).catch(() => null);
  if (!st?.is_running) return;
  await wingsPower(nodeId, uuid, "stop", 30).catch(() => undefined);
  for (let i = 0; i < 30; i++) {
    await sleep(1000);
    const s = await wingsServerState(nodeId, uuid).catch(() => null);
    if (!s?.is_running) return;
  }
  throw new Error("server tidak mau berhenti — hentikan manual lalu ulangi migrasi");
}

export async function migrateServer(
  uuid: string,
  targetNodeId: number,
  opts: { start?: boolean; onProgress?: MigrateProgress } = {},
): Promise<MigrateResult> {
  const say = opts.onProgress ?? (() => undefined);
  const srv = dbFindWingsServer(uuid);
  if (!srv) throw new Error("server tidak ada");
  const localId = dbLocalNode()?.id ?? 1;
  const from = srv.node_id ?? localId;
  if (from === targetNodeId) throw new Error("server sudah ada di node itu");
  const dst = dbGetNode(targetNodeId);
  if (!dst) throw new Error("node tujuan tidak ada");

  // Port wajib tersedia sebelum apa pun dipindah: kalau kolam tujuan kosong,
  // server akan mendarat tanpa alokasi dan Wings menolak start.
  const free = dbTakeFreePort(targetNodeId);
  if (!free) throw new Error(`kolam port node ${targetNodeId} kosong — tambahkan alokasi di node itu dulu`);

  say("menghentikan server…", 2);
  await stopAndWait(from, uuid);

  const srcRoot = volumeRootFor(from, localId);
  const dstRoot = volumeRootFor(targetNodeId, localId);
  await ensureVolumeRoot(srcRoot, from, from === localId ? null : (dbGetNode(from)?.ssh_port ?? null));
  await ensureVolumeRoot(dstRoot, targetNodeId, dst.ssh_port ?? null);

  say("menyalin volume…", 5);
  // Helper memulai rsync sebagai unit systemd transient lalu keluar; salinan
  // tidak boleh jadi anak panel karena systemd membunuh cgroup panel saat ia
  // restart (dan panel memang restart sendiri bila sshfs menggantung).
  // Nomor node tujuan + port SSH dikirim ke unit supaya ia bisa me-remount
  // sshfs sendiri setelah koneksi putus (tanpa itu salinan berhenti permanen).
  await execFileP(
    "sudo",
    ["-n", "/usr/local/bin/pterodactyl-volume", "migrate-copy", uuid, dstRoot, "--root", srcRoot],
    {
      timeout: 60_000,
      maxBuffer: 1 << 20,
      env: { ...process.env, WINGS_NODE_ID: String(targetNodeId), WINGS_SSH_PORT: String(dst.ssh_port ?? 2024) },
    },
  ).catch((e: NodeJS.ErrnoException & { stderr?: string }) => {
    throw new Error(`gagal memulai salinan: ${String(e.stderr ?? e.message).trim().slice(0, 300)}`);
  });

  // Tunggu unit selesai; .done berisi kode keluar rsync.
  const doneFile = `/run/wings-migrate-${uuid}.done`;
  const deadline = Date.now() + 6 * 3600_000;
  for (;;) {
    await sleep(3000);
    const p = await readPct(uuid);
    say(`menyalin volume… ${p}%`, 5 + Math.round(p * 0.8));
    const done = await fs.readFile(doneFile, "utf8").catch(() => "");
    if (done.trim() !== "") {
      if (done.trim() !== "0") throw new Error(`salin volume gagal (rsync kode ${done.trim()})`);
      break;
    }
    // Unit bisa mati tanpa menulis .done (mis. dibunuh); jangan menggantung.
    const alive = await execFileP("systemctl", ["is-active", `wings-migrate-${uuid}.service`])
      .then((r) => r.stdout.trim() === "active")
      .catch(() => false);
    if (!alive) {
      const again = await fs.readFile(doneFile, "utf8").catch(() => "");
      if (again.trim() !== "") {
        if (again.trim() !== "0") throw new Error(`salin volume gagal (rsync kode ${again.trim()})`);
        break;
      }
      throw new Error("proses salin berhenti tanpa hasil — periksa journalctl -u wings-migrate");
    }
    if (Date.now() > deadline) throw new Error("salin volume melebihi 6 jam — dibatalkan");
  }
  await fs.rm(doneFile, { force: true }).catch(() => undefined);

  // Catatan panel dulu, baru Wings tujuan: Wings menarik settings dari panel,
  // jadi node_id & port di DB harus sudah benar sebelum create.
  say("mendaftarkan di node tujuan…", 88);
  const restoredSkip = srv.skip_install;
  dbUpdateWingsServer(uuid, {
    node_id: targetNodeId,
    allocation_port: free.port,
    public_port: free.public_port ?? null,
    skip_install: true,
  });
  dbBindNodePort(from, srv.allocation_port, null);
  dbBindNodePort(targetNodeId, free.port, uuid);

  try {
    await wingsCreateServer(targetNodeId, uuid, Boolean(opts.start));
    await wingsSyncServer(targetNodeId, uuid).catch(() => undefined);
  } catch (e) {
    // Balikkan catatan supaya server tetap bisa dipakai di node asal.
    dbUpdateWingsServer(uuid, {
      node_id: from,
      allocation_port: srv.allocation_port,
      public_port: srv.public_port ?? null,
      skip_install: restoredSkip,
    });
    dbBindNodePort(targetNodeId, free.port, null);
    dbBindNodePort(from, srv.allocation_port, uuid);
    audit("wings.server.migrate", uuid, "gagal", { from, to: targetNodeId, error: (e as Error).message });
    throw new Error(`gagal mendaftar di node tujuan: ${(e as Error).message}`);
  }

  // skip_install hanya untuk create (jangan jalankan ulang install script egg
  // di volume yang sudah berisi data server lama).
  dbUpdateWingsServer(uuid, { skip_install: restoredSkip });

  say("menghapus container lama…", 95);
  await wingsDeleteServer(from, uuid).catch(() => undefined);
  await fs.rm(`/run/wings-migrate-${uuid}.pct`, { force: true }).catch(() => undefined);
  audit("wings.server.migrate", uuid, "ok", { from, to: targetNodeId, port: free.port });
  return { ok: true, from, to: targetNodeId, port: free.port, public_port: free.public_port ?? null };
}
