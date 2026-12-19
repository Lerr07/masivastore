// Billing: saldo (top-up manual disetujui admin) → pesanan → server Wings → perpanjangan.
// Masa aktif 30 hari, prabayar auto-potong saat jatuh tempo. Nunggak → grace 3 hari
// → suspended (Wings di-stop, start/konsol diblokir), server tidak dihapus.

import {
  audit,
  dbAddBalance,
  dbBalance,
  dbCreateOrder,
  dbCreateTopup,
  dbDeductBalance,
  dbGetOrder,
  dbGetTopup,
  dbListOrders,
  dbListTopups,
  dbSetOrder,
  dbSetTopup,
  getDb,
} from "./db";
import {
  dbDefaultNodeId,
  dbFindWingsServer,
  dbGetNode,
  dbInsertWingsServer,
  dbListEggs,
  dbUpdateWingsServer,
  dbUsedPublicPorts,
} from "./wings-db";
import { wingsCreateServer, wingsPower, wingsSyncServer } from "./wings-client";
import { startProvision } from "./provision";

export { dbBalance, dbCreateOrder, dbCreateTopup, dbGetOrder, dbGetTopup, dbListOrders, dbListTopups, dbSetOrder, dbSetTopup };

export const PERIOD_DAYS = 30;
export const GRACE_DAYS = 3;

const nowIso = () => new Date().toISOString();
const addDays = (iso: string, days: number) => new Date(new Date(iso).getTime() + days * 86400000).toISOString();

// ---------- plans ----------

export type Plan = {
  id: string;
  name: string;
  ram_mb: number;
  cpu_pct: number;
  storage_gb: number;
  slots: number;
  price_idr: number;
  best: string;
  active: number;
  sort: number;
};

const SEED_PLANS: Array<[string, string, number, number, number, number, number, string]> = [
  ["test", "Test (Uji Coba)", 1024, 50, 2, 2, 1000, "1–2 pemain · paket uji coba"],
  ["dirt", "Dirt (Starter)", 1792, 100, 5, 5, 8000, "2–5 pemain · Bedrock Vanilla / testing"],
  ["wood", "Wood (Basic)", 2816, 100, 10, 10, 16000, "5–10 pemain · Paper ringan / Bedrock"],
  ["stone", "Stone (Standard)", 3840, 150, 15, 15, 24000, "10–15 pemain · plugin menengah / crossplay"],
  ["iron", "Iron (Plus)", 4864, 200, 20, 25, 32000, "15–25 pemain · SMP, plugin lengkap"],
  ["gold", "Gold (Pro)", 6912, 250, 30, 35, 48000, "25–35 pemain · SMP ramai / modpack menengah"],
  ["diamond", "Diamond (Ultra)", 8960, 300, 40, 50, 64000, "35–50 pemain · komunitas / modpack berat"],
  ["netherite", "Netherite (Max)", 13056, 400, 60, 80, 95000, "50–80+ pemain · publik skala besar"],
];

let schemaDone = false;
export function ensureBillingSchema(): void {
  if (schemaDone) return;
  schemaDone = true;
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, ram_mb INTEGER NOT NULL, cpu_pct INTEGER NOT NULL,
      storage_gb INTEGER NOT NULL, slots INTEGER NOT NULL, price_idr INTEGER NOT NULL,
      best TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, server_uuid TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL,
      plan_id TEXT NOT NULL, price_idr INTEGER NOT NULL, period_start TEXT NOT NULL, period_end TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active', grace_end TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
  `);
  // ponytail: kolom toleran-migrasi untuk DB yang dibuat skrip awal.
  const cols = (db.prepare("PRAGMA table_info(subscriptions)").all() as Array<{ name: string }>).map((c) => c.name);
  if (!cols.includes("grace_end")) db.exec("ALTER TABLE subscriptions ADD COLUMN grace_end TEXT");
  const n = db.prepare("SELECT COUNT(*) AS c FROM plans").get() as { c: number };
  if (n.c === 0) {
    const ins = db.prepare(
      "INSERT INTO plans(id,name,ram_mb,cpu_pct,storage_gb,slots,price_idr,best,active,sort) VALUES(?,?,?,?,?,?,?,?,1,?)",
    );
    SEED_PLANS.forEach((p, i) => ins.run(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], i));
  }
}

export function listPlans(activeOnly = true): Plan[] {
  ensureBillingSchema();
  const sql = activeOnly
    ? "SELECT * FROM plans WHERE active = 1 ORDER BY sort, price_idr"
    : "SELECT * FROM plans ORDER BY sort, price_idr";
  return getDb().prepare(sql).all() as Plan[];
}

export function getPlan(id: string): Plan | null {
  ensureBillingSchema();
  return (getDb().prepare("SELECT * FROM plans WHERE id = ?").get(id) as Plan | undefined) ?? null;
}

export function updatePlan(id: string, patch: Partial<Plan>): boolean {
  ensureBillingSchema();
  const allowed: Array<keyof Plan> = ["name", "ram_mb", "cpu_pct", "storage_gb", "slots", "price_idr", "best", "active"];
  const sets: string[] = [];
  const args: Array<string | number> = [];
  for (const k of allowed) {
    if (patch[k] !== undefined) {
      sets.push(`${k} = ?`);
      args.push(patch[k] as string | number);
    }
  }
  if (!sets.length) return false;
  args.push(id);
  const info = getDb().prepare(`UPDATE plans SET ${sets.join(", ")} WHERE id = ?`).run(...args);
  return Number((info as { changes: number }).changes) > 0;
}

// ---------- subscriptions ----------

export type Subscription = {
  id: number;
  server_uuid: string;
  user_id: number;
  plan_id: string;
  price_idr: number;
  period_start: string;
  period_end: string;
  status: "active" | "grace" | "suspended";
  grace_end: string | null;
  created_at: string;
  updated_at: string;
};

export function getSub(uuid: string): Subscription | null {
  ensureBillingSchema();
  return (getDb().prepare("SELECT * FROM subscriptions WHERE server_uuid = ?").get(uuid) as Subscription | undefined) ?? null;
}

export function listSubs(userId?: number): Subscription[] {
  ensureBillingSchema();
  const sql = userId === undefined
    ? "SELECT * FROM subscriptions ORDER BY id DESC"
    : "SELECT * FROM subscriptions WHERE user_id = ? ORDER BY id DESC";
  const args = userId === undefined ? [] : [userId];
  return getDb().prepare(sql).all(...args) as Subscription[];
}

function setSub(uuid: string, patch: Partial<Subscription>): void {
  const sets: string[] = [];
  const args: Array<string | number | null> = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    sets.push(`${k} = ?`);
    args.push(v as string | number | null);
  }
  sets.push("updated_at = ?");
  args.push(nowIso());
  args.push(uuid);
  getDb().prepare(`UPDATE subscriptions SET ${sets.join(", ")} WHERE server_uuid = ?`).run(...args);
}

export function createSub(uuid: string, userId: number, plan: Plan): Subscription {
  ensureBillingSchema();
  const t = nowIso();
  getDb().prepare(
    "INSERT INTO subscriptions(server_uuid,user_id,plan_id,price_idr,period_start,period_end,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",
  ).run(uuid, userId, plan.id, plan.price_idr, t, addDays(t, PERIOD_DAYS), "active", t, t);
  return getSub(uuid)!;
}

/** Port alokasi bebas berikutnya dari 25600 ke atas. */
// ---------- penegakan ----------

export async function suspendServer(uuid: string): Promise<void> {
  const s = dbFindWingsServer(uuid);
  await wingsPower(s?.node_id ?? null, uuid, "stop").catch(() => undefined);
  dbUpdateWingsServer(uuid, { suspended: true });
  setSub(uuid, { status: "suspended" });
  audit("billing.suspend", uuid, "ok");
}

export async function resumeServer(uuid: string): Promise<void> {
  dbUpdateWingsServer(uuid, { suspended: false });
  setSub(uuid, { status: "active", grace_end: null });
  audit("billing.resume", uuid, "ok");
}

/** Perpanjang: potong saldo, geser jatuh tempo, hidupkan lagi bila tadinya suspended. */
export function renewServer(uuid: string): { ok: boolean; balance: number; error?: string } {
  const sub = getSub(uuid);
  if (!sub) return { ok: false, balance: 0, error: "langganan tidak ada" };
  const charged = dbDeductBalance(sub.user_id, sub.price_idr, `renew:${uuid}`);
  if (!charged.ok) return { ok: false, balance: charged.balance, error: "saldo tidak cukup" };
  const base = new Date(sub.period_end) > new Date() ? sub.period_end : nowIso();
  setSub(uuid, { status: "active", grace_end: null, period_end: addDays(base, PERIOD_DAYS) });
  if (sub.status === "suspended") void resumeServer(uuid);
  audit("billing.renew", uuid, "ok", { price: sub.price_idr });
  return { ok: true, balance: charged.balance };
}

/** Jalan tiap hari (systemd timer → /api/cron/billing). */
export async function billingTick(): Promise<{ renewed: number; grace: number; suspended: number; skipped: number }> {
  ensureBillingSchema();
  const out = { renewed: 0, grace: 0, suspended: 0, skipped: 0 };
  const now = new Date();
  for (const sub of listSubs()) {
    if (sub.status === "suspended") { out.skipped++; continue; }
    if (new Date(sub.period_end) > now) { out.skipped++; continue; }
    // Jatuh tempo: coba perpanjang otomatis.
    const r = dbDeductBalance(sub.user_id, sub.price_idr, `renew:${sub.server_uuid}`);
    if (r.ok) {
      setSub(sub.server_uuid, { status: "active", grace_end: null, period_end: addDays(nowIso(), PERIOD_DAYS) });
      out.renewed++;
      audit("billing.auto-renew", sub.server_uuid, "ok", { user: sub.user_id, price: sub.price_idr });
      continue;
    }
    if (!sub.grace_end) {
      setSub(sub.server_uuid, { status: "grace", grace_end: addDays(nowIso(), GRACE_DAYS) });
      out.grace++;
      audit("billing.grace", sub.server_uuid, "ok", { user: sub.user_id });
      continue;
    }
    if (now > new Date(sub.grace_end)) {
      await suspendServer(sub.server_uuid);
      out.suspended++;
    } else {
      out.skipped++;
    }
  }
  return out;
}

// ---------- top-up & pesanan ----------

export function requestTopup(userId: number, amount: number, note: string | null): number {
  return dbCreateTopup(userId, amount, note);
}

export function decideTopup(id: number, deciderId: number, approve: boolean): { ok: boolean; error?: string } {
  const t = dbGetTopup(id);
  if (!t) return { ok: false, error: "top-up tidak ada" };
  if (t.status !== "pending") return { ok: false, error: `top-up sudah berstatus ${t.status}` };
  if (approve) dbAddBalance(t.user_id, t.amount, `topup#${id}`);
  dbSetTopup(id, { status: approve ? "approved" : "rejected", decided_at: nowIso(), decided_by: deciderId });
  audit(approve ? "topup.approve" : "topup.reject", `topup#${id}`, "ok", { user: t.user_id, amount: t.amount });
  return { ok: true };
}

/**
 * Batalkan top-up `pending`. Hanya pemiliknya (atau admin). Tanpa ini salah
 * ketik nominal menggantung di antrean admin selamanya.
 */
export function cancelTopup(
  id: number,
  actorId: number,
  isAdmin: boolean,
): { ok: boolean; error?: string; status?: number } {
  const t = dbGetTopup(id);
  if (!t) return { ok: false, error: "top-up tidak ada", status: 404 };
  if (!isAdmin && t.user_id !== actorId) return { ok: false, error: "bukan top-up kamu", status: 403 };
  if (t.status !== "pending") return { ok: false, error: `top-up sudah ${t.status}`, status: 409 };
  dbSetTopup(id, { status: "cancelled", decided_at: nowIso(), decided_by: actorId });
  audit("topup.cancel", `topup#${id}`, "ok", { user: t.user_id, amount: t.amount, by: actorId });
  return { ok: true };
}

export function createOrder(
  userId: number,
  plan: string,
  name: string,
  loader: string,
  mcVersion: string,
  note: string | null,
  geyser = false,
): number {
  return dbCreateOrder({ userId, plan, serverName: name, loader, mcVersion, note, geyser });
}

/** Egg yang cocok untuk loader pesanan (nama egg mengandung loader). */
function eggForLoader(loader: string) {
  const eggs = dbListEggs();
  const l = loader.toLowerCase();
  const hit =
    eggs.find((e) => e.name.toLowerCase().includes(l)) ??
    eggs.find((e) => (l === "bedrock" && e.name.toLowerCase().includes("bedrock")) || (l === "vanilla" && e.name.toLowerCase().includes("vanilla"))) ??
    eggs[0];
  return hit ?? null;
}

/** Setujui pesanan: potong saldo, buat server Wings, catat langganan. */
export async function approveOrder(
  id: number,
  deciderId: number,
  /** Node tujuan pilihan admin; kosong = node default panel. */
  nodeId?: number | null,
): Promise<{ ok: boolean; uuid?: string; error?: string }> {
  const order = dbGetOrder(id);
  if (!order) return { ok: false, error: "pesanan tidak ada" };
  if (order.status !== "pending") return { ok: false, error: `pesanan sudah berstatus ${order.status}` };
  const plan = getPlan(order.plan);
  if (!plan) return { ok: false, error: "paket tidak dikenal" };
  const egg = eggForLoader(order.loader);
  if (!egg) return { ok: false, error: "tidak ada egg untuk loader ini" };
  // Admin boleh memilih node saat menyetujui; kalau tidak, pakai node default.
  const targetNode = nodeId ?? dbDefaultNodeId();
  if (!dbGetNode(targetNode)) return { ok: false, error: "node tujuan tidak ada" };
  const image = Object.values(egg.json.docker_images ?? {})[0] as string | undefined;
  if (!image) return { ok: false, error: "egg tidak punya docker image" };

  const charged = dbDeductBalance(order.user_id, plan.price_idr, `order#${id}:${order.server_name}`);
  if (!charged.ok) return { ok: false, error: "saldo klien tidak cukup — suruh top-up dulu" };

  // Bedrock/HP hanya untuk server Java (Bedrock murni sudah menerima pemain Bedrock).
  const withGeyser = Boolean(order.geyser) && order.loader !== "bedrock";
  let uuid: string;
  try {
    uuid = dbInsertWingsServer({
    egg_id: egg.id,
    name: order.server_name,
    image,
    memory_mb: plan.ram_mb,
    disk_mb: plan.storage_gb * 1024,
    cpu_percent: plan.cpu_pct,
    owner_id: order.user_id,
    node_id: targetNode,
    env: order.mc_version ? { MC_VERSION: order.mc_version } : {},
      skip_install: false,
      geyser: withGeyser,
    });
  } catch (e) {
    dbAddBalance(order.user_id, plan.price_idr, `refund:order#${id}`);
    return { ok: false, error: (e as Error).message };
  }
  try {
    await wingsCreateServer(dbFindWingsServer(uuid)?.node_id ?? null, uuid, false);
    await wingsSyncServer(dbFindWingsServer(uuid)?.node_id ?? null, uuid).catch(() => undefined);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    dbAddBalance(order.user_id, plan.price_idr, `refund:order#${id}`);
    dbSetOrder(id, { status: "failed", server_id: uuid, error: msg, decided_at: nowIso(), decided_by: deciderId });
    audit("order.approve", `order#${id}`, "gagal", { error: msg });
    return { ok: false, error: `gagal membuat server di Wings: ${msg}` };
  }
  createSub(uuid, order.user_id, plan);
  dbSetOrder(id, { status: "active", server_id: uuid, decided_at: nowIso(), decided_by: deciderId });
  // Server tidak langsung dinyalakan: provisioning berjalan bertahap dan berhenti
  // di `starting` sampai klien menyetujui eula.txt lewat pop-up.
  startProvision(uuid, { geyser: withGeyser });
  audit("order.approve", `order#${id}`, "ok", { uuid, plan: plan.id, user: order.user_id, node: targetNode, geyser: withGeyser });
  return { ok: true, uuid };
}

export function rejectOrder(id: number, deciderId: number, reason: string | null = null): { ok: boolean; error?: string } {
  const order = dbGetOrder(id);
  if (!order) return { ok: false, error: "pesanan tidak ada" };
  if (order.status !== "pending") return { ok: false, error: `pesanan sudah berstatus ${order.status}` };
  // Alasan penolakan disimpan di `error` (sudah dibaca klien di Riwayat pesanan);
  // `note` = catatan klien yang tidak boleh ditimpa.
  dbSetOrder(id, { status: "rejected", decided_at: nowIso(), decided_by: deciderId, error: reason?.trim() || null });
  audit("order.reject", `order#${id}`, "ok", { user: order.user_id, reason: reason?.trim() || null });
  return { ok: true };
}

export function rupiah(n: number): string {
  return "Rp " + Math.round(n).toLocaleString("id-ID");
}

/** Batalkan pesanan `pending` (klien atau admin). Saldo belum dipotong, jadi tidak ada refund. */
export function cancelOrder(
  id: number,
  actorId: number,
  isAdmin: boolean,
): { ok: boolean; error?: string; status?: number } {
  const order = dbGetOrder(id);
  if (!order) return { ok: false, error: "pesanan tidak ada", status: 404 };
  if (!isAdmin && order.user_id !== actorId) return { ok: false, error: "bukan pesanan kamu", status: 403 };
  if (order.status !== "pending") return { ok: false, error: `pesanan sudah ${order.status}`, status: 409 };
  dbSetOrder(id, { status: "cancelled", decided_at: nowIso(), decided_by: actorId });
  audit("order.cancel", `order#${id}`, "ok", { user: order.user_id, by: actorId });
  return { ok: true };
}

/** Apakah server ini sedang diskors karena tunggakan (langganan suspended)? */
export function isSuspended(uuid: string): boolean {
  const s = dbFindWingsServer(uuid);
  if (s?.suspended) return true;
  return getSub(uuid)?.status === "suspended";
}
