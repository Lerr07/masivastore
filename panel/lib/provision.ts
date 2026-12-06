// Provisioning sebagai JOB, bukan request blocking 1800 detik seperti manager.py.
//
// Kenapa: request HTTP yang menggantung 30 menit rapuh — browser ditutup, tab di-refresh,
// atau proxy memutus koneksi, dan seluruh proses jadi tak terlihat. Sekarang:
//   POST /api/provision  → buat baris `jobs`, mulai kerja di latar belakang, balas segera
//   GET  /api/provision/status → baca baris `jobs` (bisa dari tab mana pun)
// Progres tetap datang dari agent (/provision/status), tapi disimpan di DB sehingga
// bertahan meski halaman ditutup.

import { callAgent } from "./agent";
import { audit, dbBindServerPort, dbCompleteServer, dbDeleteServer, dbFreePort, dbInsertServer, dbSetServerDomain, dbSetServerOwner, dbUpdateJob } from "./db";
import type { ServerRecord } from "./types";

export type ProvisionResult = {
  host?: string;
  name?: string;
  agent_port?: number;
  token?: string;
  software?: string;
  mc_version?: string;
  port?: number;
  skipped?: string[];
  [key: string]: unknown;
};

type Progress = { pct?: number; phase?: string; failed?: boolean; ts?: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Jalankan provisioning di latar belakang. JANGAN di-await oleh route handler:
 * pemanggil harus langsung membalas ke browser.
 */
export function startProvisionJob(jobId: number, target: ServerRecord, payload: Record<string, unknown>): void {
  void runProvision(jobId, target, payload);
}

async function runProvision(jobId: number, target: ServerRecord, payload: Record<string, unknown>): Promise<void> {
  dbUpdateJob(jobId, { phase: "menghubungi agent…", pct: 2 });

  // Baris server lahir SEKARANG, bukan setelah provisioning selesai: klien yang
  // baru klik "kirim pesanan" langsung melihat servernya di /servers dengan
  // status "installing". url/token masih kosong — diisi dbCompleteServer saat
  // selesai, dan barisnya dihapus bila provisioning gagal.
  const serverId = `s${Date.now()}`;
  dbInsertServer({
    id: serverId,
    name: String(payload.name ?? "Server"),
    url: "",
    host: "",
    token: "",
    tags: ["installing"],
    install_job: jobId,
    port: Number(payload.port ?? 0) || undefined,
    public_port: Number(payload.public_port ?? 0) || undefined,
  });
  const ownerId = Number(payload.owner_id ?? 0) || 0;
  if (ownerId) dbSetServerOwner(serverId, ownerId);

  let polling = true;

  // Poller progres: agent menjawab lewat /provision/status selama /provision masih jalan.
  const poller = (async () => {
    while (polling) {
      await sleep(1500);
      if (!polling) return;
      try {
        const res = await callAgent<{ progress?: Progress }>(target, "/provision/status", { timeoutMs: 8000 });
        const p = res.progress;
        if (p && typeof p === "object") {
          dbUpdateJob(jobId, {
            pct: typeof p.pct === "number" ? p.pct : undefined,
            phase: typeof p.phase === "string" ? p.phase : undefined,
          });
        }
      } catch {
        /* agent sibuk/putus sesaat: jangan gagalkan job karena ini */
      }
    }
  })();

  try {
    const res = await callAgent<{ result?: ProvisionResult }>(target, "/provision", {
      body: payload,
      timeoutMs: 1_800_000,
    });

    polling = false;
    await poller;

    const result = res.result ?? {};
    // Port yang dipakai server = yang benar-benar dipasang agent, BUKAN yang
    // diminta. Kalau agent menolak port (bentrok) lalu memakai port lain,
    // argumen yang dikirim tidak boleh dipercaya sebagai alamat server.
    const usedPort = Number(result.port ?? payload.port ?? 25565);
    const usedPub = Number(payload.public_port ?? 0) || usedPort;
    // host WAJIB dari URL node yang dipakai wizard, bukan dari agent: agent
    // melaporkan `socket.gethostname()`, nama yang hanya resolve di mesinnya
    // sendiri (127.0.1.1) sehingga panel mendapat fetch failed di mesin lain.
    const host = new URL(target.url).hostname || target.host;
    // Rekam alokasi yang dipakai server supaya alokasi berikutnya tidak
    // menabrak dan alamat publik panel cocok dengan yang dibuka router.
    dbBindServerPort(host, usedPort, usedPub);
    // Domain: server punya domain sendiri (dari klien) → pakai itu; kalau kosong,
    // pakai domain dasar node (ala Pterodactyl) bila node punya.
    const clientDomain = String(payload.domain ?? "").trim();
    if (clientDomain || target.domain) {
      dbSetServerDomain(serverId, clientDomain || target.domain!);
    }
    const agentPort = result.agent_port;

    if (!agentPort) {
      throw new Error("agent tidak melaporkan agent_port; server tidak bisa didaftarkan otomatis");
    }

    dbCompleteServer(serverId, {
      url: `http://${host}:${agentPort}`,
      host,
      token: result.token ?? "",
      tags: [result.software ?? String(payload.software ?? ""), "baru"].filter(Boolean),
      port: usedPort,
      public_port: usedPub,
    });

    // hosts = registry NODE. Node sudah didaftarkan oleh alur "Pasang agent";
    // upsert di sini hanya menambah baris duplikat (hostname alih-alih IP).

    dbUpdateJob(jobId, {
      status: "done",
      pct: 100,
      phase: `selesai — server hidup di ${host}:${usedPort} (publik ${usedPub})`,
      detail: { serverId, name: String(payload.name ?? "Server"), host, port: usedPort, public_port: usedPub, skipped: result.skipped ?? [] },
    });
    audit("server.provision", String(payload.name ?? "Server"), "ok", { host, port: usedPort, public_port: usedPub, serverId });
  } catch (e) {
    polling = false;
    await poller.catch(() => undefined);

    const message = (e as Error).message || "gagal";
    dbDeleteServer(serverId);
    const failHost = target.host || new URL(target.url).hostname;
    const failPort = Number(payload.port ?? 0);
    if (failHost && failPort) dbFreePort(failHost, failPort);
    dbUpdateJob(jobId, { status: "failed", error: message, phase: `gagal: ${message}` });
    audit("server.provision", String(payload.name ?? ""), "failed", { error: message });
  }
}
