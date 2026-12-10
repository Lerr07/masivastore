// GET  /api/wings/node — status node (tanpa pernah mengembalikan token)
// POST /api/wings/node — simpan token_id/token/uuid Wings (owner saja)
//
// Token disimpan di tabel node_config. Panel membaca config.yml Wings
// saat setup; route ini hanya jalan sekali dan hanya untuk owner.

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { getNodeConfig, setNodeConfig } from "@/lib/wings-db";
import { wingsSystemInfo } from "@/lib/wings-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const me = await requireUser();
  if (!me || me.role !== "owner") return NextResponse.json({ error: "hanya owner" }, { status: 403 });
  const cfg = getNodeConfig();
  let wings: { ok: boolean; info?: unknown; error?: string } = { ok: false };
  if (cfg) {
    try {
      wings = { ok: true, info: await wingsSystemInfo(null) };
    } catch (e) {
      wings = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  return NextResponse.json({
    configured: Boolean(cfg),
    uuid: cfg?.uuid ?? null,
    wings: wings.ok ? "terhubung" : wings.error ?? "belum dikonfigurasi",
    system: wings.info ?? null,
  });
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return NextResponse.json({ error: "hanya owner" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { token_id?: string; token?: string; uuid?: string };
  if (!body.token_id || !body.token) return NextResponse.json({ error: "token_id dan token wajib" }, { status: 400 });
  setNodeConfig({ tokenId: body.token_id, token: body.token, uuid: body.uuid ?? "" });
  audit("wings.node.config", null, "ok");
  return NextResponse.json({ ok: true });
}
