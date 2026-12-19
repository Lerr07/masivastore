// GET    /api/wings/databases?uuid=…       → daftar database server
// POST   /api/wings/databases {uuid, name} → buat database SQLite di volume
// DELETE /api/wings/databases?uuid=…&id=…  → hapus database

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { canAccess, canWrite } from "@/lib/access";
import { dbFindWingsServer } from "@/lib/wings-db";
import { createDatabase, deleteDatabase, listDatabases } from "@/lib/databases";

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
  return NextResponse.json({ databases: listDatabases(uuid), can_write: canWrite(me, srv) });
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as { uuid?: string; name?: string };
  if (!body.uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(body.uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);
  if (!canWrite(me, srv)) return err("akses Anda hanya baca di server ini", 403);
  try {
    const row = await createDatabase(body.uuid, body.name ?? "");
    audit("db.create", body.uuid, "ok", { name: row.name });
    return NextResponse.json({ database: row }, { status: 201 });
  } catch (e) {
    return err((e as Error).message, 409);
  }
}

export async function DELETE(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const url = new URL(req.url);
  const uuid = url.searchParams.get("uuid");
  const id = Number(url.searchParams.get("id"));
  if (!uuid || !id) return err("uuid dan id wajib");
  const srv = dbFindWingsServer(uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);
  if (!canWrite(me, srv)) return err("akses Anda hanya baca di server ini", 403);
  const ok = await deleteDatabase(uuid, id);
  if (ok) audit("db.delete", uuid, "ok", { id });
  return ok ? NextResponse.json({ ok: true }) : err("database tidak ada", 404);
}
