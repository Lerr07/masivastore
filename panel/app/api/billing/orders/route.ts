// GET  /api/billing/orders — klien: miliknya; admin: semua.
// POST /api/billing/orders — klien memesan paket (status pending, menunggu admin).

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { isOwner } from "@/lib/access";
import { dbListOrders } from "@/lib/db";
import { createOrder, getPlan } from "@/lib/billing";

export async function GET() {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  return NextResponse.json(dbListOrders(isOwner(me) ? undefined : me.uid));
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as {
    plan?: string;
    name?: string;
    loader?: string;
    mc_version?: string;
    note?: string;
    geyser?: boolean;
  };
  const name = body.name?.trim();
  if (!name || name.length < 3 || name.length > 40) return NextResponse.json({ error: "nama server 3–40 karakter" }, { status: 400 });
  if (!/^[A-Za-z0-9 _-]+$/.test(name)) return NextResponse.json({ error: "nama server hanya huruf, angka, spasi, - _" }, { status: 400 });
  const plan = body.plan ? getPlan(body.plan) : null;
  if (!plan || plan.active !== 1) return NextResponse.json({ error: "paket tidak dikenal" }, { status: 400 });
  const loader = (body.loader ?? "paper").toLowerCase();
  if (!["paper", "vanilla", "bedrock", "fabric", "purpur", "forge"].includes(loader)) {
    return NextResponse.json({ error: "jenis server tidak dikenal" }, { status: 400 });
  }
  const geyser = Boolean(body.geyser) && loader !== "bedrock";
  const id = createOrder(me.uid, plan.id, name, loader, (body.mc_version ?? "").trim(), body.note?.trim() || null, geyser);
  return NextResponse.json({ id }, { status: 201 });
}
