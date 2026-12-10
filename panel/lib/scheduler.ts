// Worker jadwal + tick billing. Satu interval di dalam proses Next.
//
// Kenapa di dalam proses: tidak ada cron/timer di node ini (dulu billing hanya
// punya route tanpa pemanggil, jadi tak pernah jalan). Instrumentation hook
// Next memanggil startWorker() sekali saat server naik; worker berhenti sendiri
// saat proses mati. Tidak ada state di luar SQLite, jadi aman di-restart.
//
// ponytail: satu setInterval, bukan antrean/worker terpisah. Kalau nanti butuh
// paralelisme atau retry, pindah ke `systemd timer` + `node script` — bukan
// tambah lapisan di dalam app.

import { dbDueSchedules, dbMarkScheduleRan, type ScheduleRow } from "./db";
import { backupUsage, createBackup } from "./volume";
import { dbFindWingsServer } from "./wings-db";
import { wingsPower } from "./wings-client";

const TICK_MS = 60_000;

let started = false;
let timer: NodeJS.Timeout | null = null;
let running = false;
// billingTick cuma menyentuh langganan yang sudah jatuh tempo, jadi aman
// dipanggil sering; tiap jam cukup dan tidak membebani SQLite.
let billingCounter = 0;

export function startWorker(): void {
  if (started) return;
  started = true;
  timer = setInterval(() => {
    void tick();
  }, TICK_MS);
  // Jangan tahan proses tetap hidup hanya karena interval ini.
  timer.unref?.();
}

export function stopWorker(): void {
  if (timer) clearInterval(timer);
  timer = null;
  started = false;
}

/**
 * Satu putaran. Dipisah supaya bisa dipanggil langsung dari skrip uji tanpa
 * menunggu satu menit.
 */
export async function tick(now = Date.now()): Promise<{ ran: number; errors: number }> {
  if (running) return { ran: 0, errors: 0 };
  running = true;
  let ran = 0;
  let errors = 0;
  try {
    for (const job of dbDueSchedules(now)) {
      const errMsg = await runJob(job);
      dbMarkScheduleRan(job.id, job.every_min, errMsg);
      ran += 1;
      if (errMsg) errors += 1;
    }
    // Tick billing tiap ~1 jam (worker berdetak 60 detik).
    if (++billingCounter >= 60) {
      billingCounter = 0;
      try {
        const { billingTick } = await import("./billing");
        await billingTick();
      } catch {
        /* billing tidak boleh menghentikan jadwal server */
      }
    }
  } finally {
    running = false;
  }
  return { ran, errors };
}

async function runJob(job: ScheduleRow): Promise<string | null> {
  const srv = dbFindWingsServer(job.server_id);
  if (!srv) return "server tidak ada lagi";
  try {
    switch (job.action) {
      case "backup": {
        // Jangan menumpuk backup tanpa batas: kalau kuota sudah lewat, lewati
        // putaran ini dan catat alasannya — lebih baik daripada disk penuh.
        const used = await backupUsage(job.server_id);
        const limit = Number(process.env.BACKUP_QUOTA_MB ?? 2048) * 1024 * 1024;
        if (used >= limit) return `kuota backup penuh (${Math.round(used / 1048576)} MB)`;
        await createBackup(job.server_id, `auto-${job.id}-${new Date().toISOString().slice(0, 10)}`);
        return null;
      }
      case "start":
      case "stop":
      case "restart":
        await wingsPower(srv?.node_id ?? null, job.server_id, job.action);
        return null;
      default:
        return `aksi tidak dikenal: ${job.action}`;
    }
  } catch (e) {
    return (e as Error).message.slice(0, 200);
  }
}
