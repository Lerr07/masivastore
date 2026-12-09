// GET  /api/billing/topups  — klien: miliknya; admin: semua.
// POST /api/billing/topups  — klien mengajukan top-up (menunggu persetujuan admin).

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { isOwner } from "@/lib/access";
import { dbListTopups } from "@/lib/db";
import { requestTopup } from "@/lib/billing";

export async function GET() {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  return NextResponse.json(dbListTopups(isOwner(me) ? undefined : me.uid));
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { amount?: number; note?: string };
  const amount = Math.round(Number(body.amount ?? 0));
  if (!Number.isFinite(amount) || amount < 1000) return NextResponse.json({ error: "nominal minimal Rp 1.000" }, { status: 400 });
  if (amount > 5_000_000) return NextResponse.json({ error: "nominal maksimal Rp 5.000.000" }, { status: 400 });
  const id = requestTopup(me.uid, amount, body.note?.trim() || null);
  return NextResponse.json({ id }, { status: 201 });
}
