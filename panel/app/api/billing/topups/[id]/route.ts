// POST /api/billing/topups/[id] — admin menyetujui / menolak top-up.
// DELETE — klien membatalkan permintaannya sendiri yang masih `pending`.
//
// Tanpa DELETE, satu salah ketik nominal menggantung di antrean admin selamanya;
// klien hanya bisa mengirim permintaan kedua (duplikat).

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { isOwner } from "@/lib/access";
import { cancelTopup, decideTopup } from "@/lib/billing";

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

/** Klien membatalkan top-up miliknya yang masih pending. Admin boleh membatalkan siapa pun. */
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const { id } = await ctx.params;
  const r = cancelTopup(Number(id), me.uid, isOwner(me));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status ?? 400 });
  return NextResponse.json({ ok: true });
}
