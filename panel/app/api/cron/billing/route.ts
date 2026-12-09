// GET/POST /api/cron/billing — token rahasia, dipanggil systemd timer tiap hari.
// Perpanjang langganan yang jatuh tempo (potong saldo) → grace → suspend.

import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { billingTick } from "@/lib/billing";

function tokenOk(req: NextRequest): boolean {
  const want = process.env.BILLING_CRON_TOKEN ?? "";
  if (!want) return false;
  const got = req.headers.get("x-billing-token") ?? req.nextUrl.searchParams.get("token") ?? "";
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function run(req: NextRequest) {
  if (!tokenOk(req)) return NextResponse.json({ error: "token salah" }, { status: 401 });
  const r = await billingTick();
  return NextResponse.json({ ok: true, ...r });
}

export async function GET(req: NextRequest) {
  return run(req);
}
export async function POST(req: NextRequest) {
  return run(req);
}
