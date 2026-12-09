// POST /api/billing/topups/[id] — admin menyetujui / menolak top-up.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { isOwner } from "@/lib/access";
import { decideTopup } from "@/lib/billing";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (!isOwner(me)) return NextResponse.json({ error: "hanya admin" }, { status: 403 });
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  if (body.action !== "approve" && body.action !== "reject") return NextResponse.json({ error: "action wajib" }, { status: 400 });
  const r = decideTopup(Number(id), me.uid, body.action === "approve");
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
