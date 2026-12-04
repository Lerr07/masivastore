// Pesanan sewa server: buat (klien) → setujui (owner) → provisioning otomatis.
// Status: pending → provisioning → active | failed, atau rejected.

import { callAgent } from "./agent";
import { audit, dbCreateJob, dbGetJob, dbGetOrder, dbListOrders, dbSetOrder } from "./db";
import { listHosts } from "./registry";
import { startProvisionJob } from "./provision";
import { NODE_HEADROOM_MB, planById } from "./plans";
import { refundBalance } from "./saldo";
import type { NodeCapacity, ServerRecord } from "./types";

export type OrderRow = {
  id: number;
  user_id: number;
  username?: string;
  plan: string;
  server_name: string;
  loader: string;
  mc_version: string;
  status: "pending" | "provisioning" | "active" | "failed" | "rejected";
  note: string | null;
  job_id: number | null;
  server_id: string | null;
  error: string | null;
  created_at: string;
  decided_at: string | null;
  decided_by: number | null;
};

/** Cari node yang benar-benar masih punya RAM untuk paket ini. */
async function pickHost(ramMb: number): Promise<{ host: string; url: string; token: string; freeMb: number } | null> {
  const hosts = await listHosts();
  let best: { host: string; url: string; token: string; freeMb: number } | null = null;

  for (const h of hosts) {
    try {
      const cap = await callAgent<NodeCapacity>({ url: h.url, token: h.token }, "/node", {
        timeoutMs: 8_000,
      });
      // agent mengirim free sebagai objek bersarang; /api/hosts yang meratakan.
      const flat = cap as unknown as { free?: { mem_mb?: number }; alloc?: { mem_mb?: number } };
      const free = Number(cap.free_mem_mb ?? flat.free?.mem_mb ?? (Number(cap.mem_mb ?? 0) - Number(flat.alloc?.mem_mb ?? cap.alloc_mem_mb ?? 0)));
      if (free < ramMb + NODE_HEADROOM_MB) continue;
      if (!best || free > best.freeMb) best = { host: h.host, url: h.url, token: h.token, freeMb: free };
    } catch {
      /* node mati / agent lama: lewati */
    }
  }
  return best;
}

/**
 * Setujui pesanan: pilih node, jalankan job provisioning, tandai `provisioning`.
 * Tidak di-await ke browser — job berjalan di latar seperti wizard owner.
 */
export async function approveOrder(orderId: number, deciderId: number): Promise<{ jobId: number; host: string }> {
  const order = dbGetOrder(orderId);
  if (!order) throw new Error("pesanan tidak ada");
  if (order.status !== "pending") throw new Error(`pesanan sudah berstatus ${order.status}`);

  const plan = planById(order.plan);
  if (!plan) throw new Error("paket tidak dikenal");

  const host = await pickHost(plan.ram_mb);
  if (!host) throw new Error(`tidak ada node dengan RAM bebas ≥ ${plan.ram_mb + NODE_HEADROOM_MB} MB`);

  const target: ServerRecord = { id: `host:${host.host}`, name: host.host, url: host.url, host: host.host, token: host.token };
  const payload: Record<string, unknown> = {
    name: order.server_name,
    motd: order.server_name,
    software: order.loader,
    mc_version: order.mc_version,
    heap_mb: plan.heap_mb,
    ram_mb: plan.ram_mb,
    cpu_pct: plan.cpu_pct,
    max_players: plan.slots,
    owner_id: order.user_id,
    online_mode: true,
    whitelist: false,
    eula: true,
    extras: {},
    mods: [],
  };

  const jobId = dbCreateJob("provision", `pesanan#${orderId}`, "menyiapkan…");
  dbSetOrder(orderId, { status: "provisioning", job_id: jobId, decided_at: new Date().toISOString(), decided_by: deciderId });
  audit("order.approve", `pesanan#${orderId}`, "ok", { host: host.host, plan: plan.id, jobId, server: order.server_name });

  startProvisionJob(jobId, target, payload);
  return { jobId, host: host.host };
}

/**
 * Rekonsiliasi status: job yang sudah selesai memindahkan pesanan ke active/failed.
 * Dipanggil saat daftar pesanan dibaca — tanpa worker terpisah.
 */
export function syncOrders(): void {
  for (const o of dbListOrders() as OrderRow[]) {
    if (o.status !== "provisioning" || !o.job_id) continue;
    const job = dbGetJob(o.job_id);
    if (!job) continue;
    if (job.status === "done") {
      let serverId: string | null = null;
      try {
        serverId = job.detail ? (JSON.parse(job.detail) as { serverId?: string }).serverId ?? null : null;
      } catch {
        serverId = null;
      }
      dbSetOrder(o.id, { status: "active", server_id: serverId });
      audit("order.active", `pesanan#${o.id}`, "ok", { serverId });
    } else if (job.status === "failed") {
      const plan = planById(o.plan);
      // Uang sudah dipotong saat pesanan dibuat; kalau server gagal lahir,
      // klien tidak boleh menanggungnya. Ref-nya unik per pesanan supaya
      // syncOrders yang terpanggil berkali-kali tidak menambah saldo dua kali.
      if (plan && plan.price_idr > 0) refundBalance(o.user_id, plan.price_idr, `order#${o.id}`);
      dbSetOrder(o.id, { status: "failed", error: job.error ?? "provisioning gagal" });
      audit("order.failed", `pesanan#${o.id}`, "failed", { error: job.error, refunded: plan?.price_idr ?? 0 });
    }
  }
}

