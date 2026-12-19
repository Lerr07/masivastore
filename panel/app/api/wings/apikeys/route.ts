// GET    /api/wings/apikeys?uuid=…              → daftar API key server ini
// POST   /api/wings/apikeys {uuid, name, scopes} → buat kunci (nilai mentah hanya sekali)
// DELETE /api/wings/apikeys?id=…                 → cabut kunci milik sendiri

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { canAccess, canWrite } from "@/lib/access";
import { dbFindWingsServer } from "@/lib/wings-db";
import { API_SCOPES, createApiKey, listApiKeys, revokeApiKey } from "@/lib/apikeys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const uuid = new URL(req.url).searchParams.get("uuid");
  if (!uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);
  return NextResponse.json({ keys: listApiKeys(me.uid, uuid), scopes: API_SCOPES, can_write: canWrite(me, srv) });
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as { uuid?: string; name?: string; scopes?: string[] };
  if (!body.uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(body.uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);
  if (!canWrite(me, srv)) return err("akses Anda hanya baca di server ini", 403);
  const scopes = Array.isArray(body.scopes) ? body.scopes : ["read", "control"];
  const { key, row } = createApiKey(me.uid, body.uuid, body.name ?? "", scopes);
  audit("apikey.create", body.uuid, "ok", { name: row.name, scopes: row.scopes, prefix: row.prefix });
  return NextResponse.json({ key, row }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const url = new URL(req.url);
  const id = Number(url.searchParams.get("id"));
  if (!id) return err("id wajib");
  const ok = revokeApiKey(me.uid, id);
  if (ok) audit("apikey.revoke", null, "ok", { id });
  return ok ? NextResponse.json({ ok: true }) : err("kunci tidak ada", 404);
}
