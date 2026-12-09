// POST /api/billing/renew — klien memperpanjang langganan server miliknya sendiri.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { isOwner } from "@/lib/access";
import { dbFindWingsServer } from "@/lib/wings-db";
import { renewServer } from "@/lib/billing";

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { uuid?: string };
  if (!body.uuid) return NextResponse.json({ error: "uuid wajib" }, { status: 400 });
  const srv = dbFindWingsServer(body.uuid);
  if (!srv) return NextResponse.json({ error: "server tidak ada" }, { status: 404 });
  if (!isOwner(me) && srv.owner_id !== me.uid) return NextResponse.json({ error: "bukan server Anda" }, { status: 403 });
  const r = renewServer(body.uuid);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true, balance: r.balance });
}
