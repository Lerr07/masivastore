// GET  /api/topups — permintaan isi saldo (member: miliknya; owner: semua).
// POST /api/topups — klien mengajukan top-up (status pending, menunggu verifikasi transfer).

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit, dbBalance, dbCreateTopup, dbListLedger, dbListTopups } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const rows = dbListTopups(me.role === "owner" ? undefined : me.uid);
  const ledger = me.role === "owner" ? [] : dbListLedger(me.uid);
  return NextResponse.json(
    { balance: me.uid > 0 ? dbBalance(me.uid) : 0, topups: rows, ledger },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  const me = await requireUser();
  if (!me || me.uid <= 0) return NextResponse.json({ error: "belum masuk" }, { status: 401 });

  let body: { amount?: number; note?: string };
  try {
    body = (await req.json()) as { amount?: number; note?: string };
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const amount = Math.round(Number(body.amount ?? 0));
  if (!Number.isFinite(amount) || amount < 10_000 || amount > 2_000_000) {
    return NextResponse.json({ error: "nominal top-up Rp10.000 – Rp2.000.000" }, { status: 400 });
  }

  const pending = dbListTopups(me.uid).filter((t) => t.status === "pending");
  if (pending.length >= 3) {
    return NextResponse.json({ error: "masih ada top-up menunggu verifikasi" }, { status: 409 });
  }

  const id = dbCreateTopup(me.uid, amount, String(body.note ?? "").slice(0, 200) || null);
  audit("topup.create", `topup#${id}`, "ok", { amount, user: me.username });
  return NextResponse.json({ ok: true, id }, { headers: { "Cache-Control": "no-store" } });
}
