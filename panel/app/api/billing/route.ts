// GET /api/billing — ringkasan klien: saldo, mutasi, langganan, top-up, pesanan.
//
// "Langganan saya" = server yang benar-benar dimiliki user, BUKAN hanya baris tabel
// subscriptions: server lama/uji/manual tidak punya baris itu dan tetap harus muncul
// di Billing klien. Baris subscriptions hanya menambah harga & jatuh tempo.

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { dbBalance, dbListOrders, dbListTopups, getDb } from "@/lib/db";
import { dbListWingsServers } from "@/lib/wings-db";
import { listPlans, listSubs, type Subscription } from "@/lib/billing";

export type SubView = {
  server_uuid: string;
  server_name: string;
  kind: string;
  plan_id: string | null;
  price_idr: number;
  period_end: string | null;
  status: "active" | "grace" | "suspended" | "unpaid";
  grace_end: string | null;
};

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

  const byUuid = new Map<string, Subscription>(listSubs().map((s) => [s.server_uuid, s]));
  const mine = dbListWingsServers().filter((s) => me.role === "owner" || s.owner_id === me.uid);
  const subscriptions: SubView[] = mine.map((s) => {
    const sub = byUuid.get(s.uuid);
    return {
      server_uuid: s.uuid,
      server_name: s.name,
      kind: s.egg.name,
      plan_id: sub?.plan_id ?? null,
      price_idr: sub?.price_idr ?? 0,
      period_end: sub?.period_end ?? null,
      status: (sub?.status ?? "unpaid") as SubView["status"],
      grace_end: sub?.grace_end ?? null,
    };
  });

  return NextResponse.json({
    balance: dbBalance(me.uid),
    ledger,
    subscriptions,
    topups: dbListTopups(me.uid),
    orders: dbListOrders(me.uid),
    plans: listPlans(true),
    role: me.role,
  });
}
