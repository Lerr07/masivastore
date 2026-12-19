// POST /api/billing/orders/[id] — admin menyetujui (potong saldo + buat server Wings) / menolak.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { isOwner } from "@/lib/access";
import { approveOrder, cancelOrder, rejectOrder } from "@/lib/billing";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (!isOwner(me)) return NextResponse.json({ error: "hanya admin" }, { status: 403 });
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { action?: string; node_id?: number | null; reason?: string | null };
  if (body.action === "approve") {
    const nodeId = body.node_id ? Math.floor(Number(body.node_id)) : null;
    const r = await approveOrder(Number(id), me.uid, nodeId);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true, uuid: r.uuid });
  }
  if (body.action === "reject") {
    const r = rejectOrder(Number(id), me.uid, typeof body.reason === "string" ? body.reason : null);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "cancel") {
    const r = cancelOrder(Number(id), me.uid, isOwner(me));
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status ?? 400 });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "action wajib" }, { status: 400 });
}
