// GET  /api/billing/admin — semua langganan, pesanan, top-up, paket, saldo user (admin saja).
// PATCH /api/billing/admin — edit paket / sesuaikan saldo user.

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { isOwner } from "@/lib/access";
import { dbAddBalance, dbListOrders, dbListTopups, getDb } from "@/lib/db";
import { listPlans, listSubs, updatePlan, type Plan } from "@/lib/billing";
import { dbDefaultNodeId, dbListNodes, dbSetDefaultNodeId } from "@/lib/wings-db";

async function adminOnly() {
  const me = await requireUser();
  if (!me) return null;
  return isOwner(me) ? me : null;
}

export async function GET() {
  const me = await adminOnly();
  if (!me) return NextResponse.json({ error: "hanya admin" }, { status: 403 });
  const users = (
    getDb().prepare("SELECT id, username, name, role, balance FROM users ORDER BY id").all() as Array<
      Record<string, unknown>
    >
  ).map((u) => ({
    id: Number(u.id),
    username: String(u.username),
    name: String(u.name ?? ""),
    role: String(u.role),
    balance: Number(u.balance ?? 0),
  }));
  // Daftar node + node default: admin memilih ke mesin mana pesanan dibuat.
  const nodes = dbListNodes().map((n) => ({ id: n.id, name: n.name, fqdn: n.fqdn, location_id: n.location_id ?? null }));
  return NextResponse.json({
    subscriptions: listSubs(),
    orders: dbListOrders(),
    topups: dbListTopups(),
    plans: listPlans(false),
    users,
    nodes,
    default_node_id: dbDefaultNodeId(),
  });
}

export async function PATCH(req: NextRequest) {
  const me = await adminOnly();
  if (!me) return NextResponse.json({ error: "hanya admin" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as {
    op?: string;
    id?: string;
    user_id?: number;
    amount?: number;
    note?: string;
    plan?: Partial<Plan>;
    node_id?: number | null;
  };
  if (body.op === "plan" && body.id && body.plan) {
    const ok = updatePlan(body.id, body.plan);
    return NextResponse.json({ ok }, { status: ok ? 200 : 400 });
  }
  if (body.op === "default_node") {
    try {
      dbSetDefaultNodeId(body.node_id ? Math.floor(Number(body.node_id)) : null);
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, default_node_id: dbDefaultNodeId() });
  }
  if (body.op === "adjust" && body.user_id) {
    const amount = Math.round(Number(body.amount ?? 0));
    if (!amount) return NextResponse.json({ error: "nominal tidak valid" }, { status: 400 });
    const balance = dbAddBalance(body.user_id, amount, body.note?.trim() || `admin#${me.uid}`);
    return NextResponse.json({ ok: true, balance });
  }
  return NextResponse.json({ error: "operasi tidak dikenal" }, { status: 400 });
}
