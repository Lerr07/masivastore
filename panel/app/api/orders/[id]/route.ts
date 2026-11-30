// POST /api/orders/[id] {op:"approve"|"reject"} — khusus pemilik panel.
// approve = pilih node otomatis + jalankan provisioning; reject = tutup pesanan.

import { NextResponse } from "next/server";
import { authEnabled, requireUser } from "@/lib/auth";
import { audit, dbGetOrder, dbSetOrder } from "@/lib/db";
import { approveOrder, syncOrders } from "@/lib/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (authEnabled() && me.role !== "owner") {
    return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });
  }

  const { id } = await ctx.params;
  const orderId = Number(id);
  const order = dbGetOrder(orderId);
  if (!order) return NextResponse.json({ error: "pesanan tidak ada" }, { status: 404 });

  let op = "";
  try {
    op = String(((await req.json()) as { op?: string }).op ?? "");
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  if (op === "reject") {
    if (order.status !== "pending") return NextResponse.json({ error: `pesanan berstatus ${order.status}` }, { status: 409 });
    dbSetOrder(orderId, { status: "rejected", decided_at: new Date().toISOString(), decided_by: me.uid });
    audit("order.reject", `pesanan#${orderId}`, "ok", { server: order.server_name });
    syncOrders();
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }

  if (op !== "approve") return NextResponse.json({ error: "op harus approve atau reject" }, { status: 400 });

  try {
    const res = await approveOrder(orderId, me.uid);
    syncOrders();
    return NextResponse.json({ ok: true, ...res }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const message = (e as Error).message;
    audit("order.approve", `pesanan#${orderId}`, "failed", { error: message });
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
