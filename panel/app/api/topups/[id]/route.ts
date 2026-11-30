// POST /api/topups/[id] {op:"approve"|"reject"} — owner memverifikasi transfer.
// approve = saldo user bertambah + tercatat di ledger; reject = ditutup tanpa perubahan.

import { NextResponse } from "next/server";
import { authEnabled, requireUser } from "@/lib/auth";
import { audit, dbAddBalance, dbGetTopup, dbSetTopup } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (authEnabled() && me.role !== "owner") {
    return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });
  }

  const { id } = await ctx.params;
  const topupId = Number(id);
  const t = dbGetTopup(topupId);
  if (!t) return NextResponse.json({ error: "top-up tidak ada" }, { status: 404 });
  if (t.status !== "pending") return NextResponse.json({ error: `sudah ${t.status}` }, { status: 409 });

  let op = "";
  try {
    op = String(((await req.json()) as { op?: string }).op ?? "");
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  if (op === "approve") {
    const balance = dbAddBalance(t.user_id, t.amount, `topup#${topupId}`);
    dbSetTopup(topupId, { status: "approved", decided_at: new Date().toISOString(), decided_by: me.uid });
    audit("topup.approve", `topup#${topupId}`, "ok", { amount: t.amount, user_id: t.user_id, balance });
    return NextResponse.json({ ok: true, balance }, { headers: { "Cache-Control": "no-store" } });
  }

  if (op === "reject") {
    dbSetTopup(topupId, { status: "rejected", decided_at: new Date().toISOString(), decided_by: me.uid });
    audit("topup.reject", `topup#${topupId}`, "ok", { amount: t.amount, user_id: t.user_id });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.json({ error: "op harus approve atau reject" }, { status: 400 });
}
