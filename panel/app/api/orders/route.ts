// GET  /api/orders — pesanan sendiri (member) atau semua (owner), status disinkronkan dulu.
// POST /api/orders — klien membuat pesanan. Saldo dipotong di sini; kalau cukup,
// pesanan langsung diproses (tanpa menunggu persetujuan manual).

import { NextResponse } from "next/server";
import { authEnabled, requireUser } from "@/lib/auth";
import { audit, dbBalance, dbCreateOrder, dbListOrders, dbSetOrder } from "@/lib/db";
import { approveOrder, syncOrders } from "@/lib/orders";
import { chargeBalance, refundBalance } from "@/lib/saldo";
import { planById } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });

  syncOrders();
  const rows = dbListOrders(me.role === "owner" ? undefined : me.uid);
  return NextResponse.json(
    { orders: rows, balance: me.uid > 0 ? dbBalance(me.uid) : 0 },
    { headers: { "Cache-Control": "no-store" } },
  );
}

type Body = { plan?: string; server_name?: string; loader?: string; mc_version?: string; note?: string };

export async function POST(req: Request) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (!authEnabled()) {
    return NextResponse.json({ error: "gerbang login belum aktif — pesanan butuh akun" }, { status: 400 });
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const plan = planById(String(body.plan ?? ""));
  if (!plan) return NextResponse.json({ error: "paket tidak dikenal" }, { status: 400 });

  const name = String(body.server_name ?? "").trim();
  if (!/^[A-Za-z0-9 _.-]{3,32}$/.test(name)) {
    return NextResponse.json({ error: "nama server 3–32 karakter (huruf, angka, spasi, . _ -)" }, { status: 400 });
  }

  const loader = String(body.loader ?? "fabric").toLowerCase();
  if (!["fabric", "paper", "purpur", "vanilla", "bedrock"].includes(loader)) {
    return NextResponse.json({ error: "jenis server harus fabric, paper, atau purpur" }, { status: 400 });
  }

  const mcVersion = String(body.mc_version ?? "").trim();
  // Bedrock memakai 4 segmen (1.21.100.20); Java 1–3 segmen.
  if (!/^\d+(\.\d+){1,3}$/.test(mcVersion)) {
    return NextResponse.json({ error: "versi Minecraft tidak valid (contoh 1.21.4 atau 1.21.100.20)" }, { status: 400 });
  }

  const mine = dbListOrders(me.uid).filter((o) => o.status === "pending" || o.status === "provisioning");
  if (mine.length > 0) {
    return NextResponse.json({ error: "masih ada pesanan yang belum selesai" }, { status: 409 });
  }

  // Saldo dipotong lebih dulu: tanpa saldo cukup, pesanan tidak pernah lahir.
  const charge = chargeBalance(me.uid, plan.price_idr, `order:${name}`);
  if (!charge.ok) {
    audit("order.create", name, "failed", { reason: charge.error, plan: plan.id });
    return NextResponse.json({ error: charge.error, balance: dbBalance(me.uid), price: plan.price_idr }, { status: 402 });
  }

  const id = dbCreateOrder({
    userId: me.uid,
    plan: plan.id,
    serverName: name,
    loader,
    mcVersion,
    note: String(body.note ?? "").slice(0, 300) || null,
  });
  audit("order.create", `pesanan#${id}`, "ok", { plan: plan.id, name, loader, mcVersion, user: me.username, charged: plan.price_idr });

  try {
    const res = await approveOrder(id, me.uid);
    syncOrders();
    return NextResponse.json(
      { ok: true, id, auto: true, host: res.host, jobId: res.jobId, balance: dbBalance(me.uid) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    // Tidak ada node yang muat: batalkan pesanan dan kembalikan saldo (tidak ada yang hilang).
    const message = (e as Error).message;
    dbSetOrder(id, { status: "failed", error: message });
    refundBalance(me.uid, plan.price_idr, `order#${id}`);
    audit("order.create", `pesanan#${id}`, "failed", { reason: message, refunded: plan.price_idr });
    return NextResponse.json({ error: message, refunded: plan.price_idr, balance: dbBalance(me.uid) }, { status: 409 });
  }
}
