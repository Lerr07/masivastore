// GET /api/billing — ringkasan klien: saldo, mutasi, langganan, top-up, pesanan.
// GET /api/billing/plans — daftar paket (semua paket, lalu panel memfilter sendiri).

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { dbBalance, dbListOrders, dbListTopups, getDb } from "@/lib/db";
import { listPlans, listSubs } from "@/lib/billing";

export async function GET() {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const ledger = (
    getDb()
      .prepare("SELECT * FROM balance_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 50")
      .all(me.uid) as Array<Record<string, unknown>>
  ).map((r) => ({
    delta: Number(r.delta),
    balance_after: Number(r.balance_after),
    ref: (r.ref as string | null) ?? null,
    created_at: String(r.created_at),
  }));
  return NextResponse.json({
    balance: dbBalance(me.uid),
    ledger,
    subscriptions: listSubs(me.uid),
    topups: dbListTopups(me.uid),
    orders: dbListOrders(me.uid),
    plans: listPlans(true),
    role: me.role,
  });
}
