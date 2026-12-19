// Provisioning server baru sebagai satu alur yang terlihat klien:
//
//   installing → installing-geyser → configuring → starting → running
//
// `installing`        Wings menjalankan install script egg (unduh jar server).
// `installing-geyser` (opsional) unduh Geyser + Floodgate lewat node.
// `configuring`       panel menulis config (Geyser config.yml dari template, eula.txt=false).
// `starting`          menunggu klien menyetujui eula.txt (pop-up).
// `running`           server menyala setelah EULA disetujui.
//
// Status hidup di wings_servers.provision_status supaya daftar server & detail
// bisa membacanya tanpa memanggil Wings; progres rinci (fase + persen) di tabel
// jobs (kind = "provision").

import { promises as fs } from "node:fs";
import { audit, dbCreateJob, dbRunningJob, dbUpdateJob, getDb } from "./db";
import { dbFindWingsServer, dbGetNode, dbLocalNode, dbSetProvision, dbUpdateWingsServer } from "./wings-db";
import { wingsPower, wingsServerState, wingsSyncServer } from "./wings-client";
import { configureGeyser } from "./geyser";
import { ensureVolumeRoot, safeJoin, volumeDir, volumeRootFor, withWritable } from "./volume";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const INSTALL_TIMEOUT_MS = 10 * 60_000;
const START_TIMEOUT_MS = 3 * 60_000;

export const PROVISION_LABEL: Record<string, string> = {
  installing: "installing",
  "installing-geyser": "installing-geyser",
  configuring: "configuring",
  starting: "starting",
  running: "running",
  failed: "gagal",
};

/** Job provisioning yang masih berjalan untuk server ini (kalau ada). */
/** Ringkasan provisioning untuk UI: status kolom + job terakhir (fase, persen). */
export function provisionSnapshot(uuid: string) {
  const srv = dbFindWingsServer(uuid);
  if (!srv) return null;
  const row = getDb()
    .prepare("SELECT id, kind, phase, pct, status, error FROM jobs WHERE target = ? AND kind IN ('provision','start') ORDER BY id DESC LIMIT 1")
    .get(uuid) as { id: number; kind: string; phase: string | null; pct: number; status: string; error: string | null } | undefined;
  return {
    status: srv.provision_status,
    error: srv.provision_error,
    geyser: srv.geyser,
    job: row ? { id: row.id, kind: row.kind, phase: row.phase, pct: row.pct, status: row.status, error: row.error } : null,
  };
}

async function volumeOf(uuid: string) {
  const srv = dbFindWingsServer(uuid);
  if (!srv) throw new Error("server tidak ada");
  const localId = dbLocalNode()?.id ?? 1;
  const nodeId = srv.node_id ?? localId;
  const root = volumeRootFor(nodeId, localId);
  await ensureVolumeRoot(root, nodeId, nodeId === localId ? null : (dbGetNode(nodeId)?.ssh_port ?? null));
  return { srv, root, vol: volumeDir(uuid, root) };
}

/**
 * Mulai alur provisioning. Server HARUS sudah terdaftar di Wings lebih dulu
 * (pemanggil sudah memanggil wingsCreateServer) — kegagalan di sana tetap
 * dilaporkan sinkron ke pemanggil seperti sebelumnya.
 */
export function startProvision(uuid: string, opts: { geyser?: boolean } = {}): { job: number; already: boolean } {
  const running = dbRunningJob("provision");
  if (running && running.target === uuid) return { job: running.id, already: true };
  const geyser = Boolean(opts.geyser);
  dbUpdateWingsServer(uuid, { geyser, provision_status: "installing", provision_error: null });
  const job = dbCreateJob("provision", uuid, "installing — mengunduh file server…");
  void runProvision(uuid, geyser, job);
  return { job, already: false };
}

async function waitForInstall(
  uuid: string,
  say: (phase: string, pct: number) => void,
): Promise<"ok" | "failed" | "timeout"> {
  const started = Date.now();
  const deadline = started + INSTALL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const cur = dbFindWingsServer(uuid);
    if (!cur) return "failed";
    if (cur.status === "install_failed" || cur.status === "reinstall_failed") return "failed";
    if (cur.installed_at) return "ok";
    const sec = Math.round((Date.now() - started) / 1000);
    say(`installing — mengunduh file server… (${sec}s)`, 8 + Math.min(24, Math.round(sec / 8)));
    await sleep(2000);
  }
  return "timeout";
}

async function runProvision(uuid: string, geyser: boolean, job: number): Promise<void> {
  const say = (phase: string, pct: number) => dbUpdateJob(job, { phase, pct });
  try {
    const srv0 = dbFindWingsServer(uuid);
    if (!srv0) throw new Error("server tidak ada");

    // ---- 1. installing: jar server diunduh Wings lewat install script egg.
    dbSetProvision(uuid, "installing");
    say("installing — mengunduh file server…", 6);
    if (!srv0.installed_at && !srv0.skip_install) {
      const outcome = await waitForInstall(uuid, say);
      if (outcome === "failed") {
        throw new Error("install script egg gagal — unduhan file server tidak selesai. Cek tab Activity atau konsol.");
      }
      if (outcome === "timeout") {
        throw new Error("file server belum selesai diunduh setelah 10 menit — cek koneksi node lalu ulangi provisioning.");
      }
    }

    // ---- 2. installing-geyser: Geyser + Floodgate (+ dependensi) ke folder server.
    if (geyser) {
      dbSetProvision(uuid, "installing-geyser");
      say("installing-geyser — mengunduh Geyser & Floodgate…", 32);
      let flipped = false;
      await configureGeyser(uuid, (phase, pct) => {
        // configureGeyser menulis config di paruh akhir; tampilkan sebagai `configuring`.
        if (!flipped && (pct >= 45 || /config/i.test(phase))) {
          flipped = true;
          dbSetProvision(uuid, "configuring");
        }
        say(flipped ? `configuring — ${phase}` : `installing-geyser — ${phase}`, 32 + Math.round((pct / 100) * 33));
      });
      if (!flipped) dbSetProvision(uuid, "configuring");
    } else {
      say("configuring — menyiapkan konfigurasi server…", 62);
      dbSetProvision(uuid, "configuring");
    }

    // ---- 3. configuring: eula.txt=false supaya server berhenti sampai disetujui,
    //         lalu sinkronkan konfigurasi ke Wings.
    const { srv, root, vol } = await volumeOf(uuid);
    await withWritable(
      uuid,
      async () => {
        const eula = safeJoin(vol, "eula.txt");
        const cur = await fs.readFile(eula, "utf8").catch(() => null);
        if (cur === null) await fs.writeFile(eula, "eula=false\n", "utf8");
      },
      root,
    );
    await wingsSyncServer(srv.node_id, uuid).catch(() => undefined);

    // ---- 4. starting: menunggu persetujuan eula.txt (pop-up di panel).
    dbSetProvision(uuid, "starting");
    say("starting — menunggu persetujuan eula.txt", 95);
    dbUpdateJob(job, {
      phase: "starting — menunggu persetujuan eula.txt",
      pct: 95,
      status: "done",
      detail: { needs_eula: true, geyser },
    });
    audit("provision.ready", uuid, "ok", { geyser });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    dbSetProvision(uuid, "failed", msg);
    dbUpdateJob(job, { status: "failed", error: msg.slice(0, 600) });
    audit("provision.failed", uuid, "gagal", { error: msg, geyser });
  }
}

/**
 * Klien menyetujui eula.txt: tulis eula=true, nyalakan server, tunggu sampai
 * benar-benar running. Dipanggil dari dialog EULA (status `starting`).
 */
export async function approveEula(uuid: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const srv = dbFindWingsServer(uuid);
  if (!srv) return { ok: false, error: "server tidak ada" };
  try {
    const { root, vol } = await volumeOf(uuid);
    await withWritable(uuid, () => fs.writeFile(safeJoin(vol, "eula.txt"), "eula=true\n", "utf8"), root);
    await wingsSyncServer(srv.node_id, uuid).catch(() => undefined);
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  dbSetProvision(uuid, "starting", null);
  const job = dbCreateJob("start", uuid, "starting — menyalakan server…");
  void (async () => {
    const started = Date.now();
    try {
      await wingsPower(srv.node_id, uuid, "start", 20);
      let sawStarting = false;
      while (Date.now() - started < START_TIMEOUT_MS) {
        await sleep(2000);
        const st = await wingsServerState(srv.node_id, uuid).catch(() => null);
        if (st?.state === "running") {
          dbSetProvision(uuid, "running");
          dbUpdateJob(job, { phase: "running", pct: 100, status: "done", detail: { running: true } });
          audit("provision.running", uuid, "ok");
          return;
        }
        if (st?.state === "starting") sawStarting = true;
        // Pernah starting lalu jatuh ke offline = proses mati sebelum siap.
        if (sawStarting && st && st.state !== "starting" && st.state !== "running") {
          throw new Error("server berhenti saat start — cek konsol (kemungkinan error konfigurasi atau RAM kurang)");
        }
        const sec = Math.round((Date.now() - started) / 1000);
        dbUpdateJob(job, { phase: `starting — menyalakan server… (${sec}s)`, pct: Math.min(96, 10 + sec) });
      }
      throw new Error("server belum menyala setelah 3 menit — cek konsol");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      dbSetProvision(uuid, "failed", msg);
      dbUpdateJob(job, { status: "failed", error: msg.slice(0, 600) });
      audit("provision.start_failed", uuid, "gagal", { error: msg });
    }
  })();
  return { ok: true };
}
