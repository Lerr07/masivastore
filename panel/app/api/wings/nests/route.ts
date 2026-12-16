// GET    /api/wings/nests        — daftar nest + jumlah egg di dalamnya
// POST   /api/wings/nests        — buat nest {name, description}
// PATCH  /api/wings/nests        — {id, name?, description?} atau {egg_id, nest_id|null}
// DELETE /api/wings/nests?id=    — hapus (harus kosong dari egg)
//
// Nest = grup egg (Pterodactyl: Minecraft, Source Engine, …). Egg yang belum
// masuk nest tetap bisa dipakai; UI hanya mengelompokkan.

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbDeleteNest, dbInsertNest, dbListNests, dbSetEggNest } from "@/lib/wings-db";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const NAME_RE = /^[A-Za-z0-9 ._:-]{1,80}$/;

export async function GET() {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  return NextResponse.json(dbListNests());
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const body = (await req.json().catch(() => ({}))) as { name?: string; description?: string };
  const name = String(body.name ?? "").trim();
  if (!NAME_RE.test(name)) return err("nama nest tidak valid");
  try {
    const id = dbInsertNest(name, String(body.description ?? "").trim());
    audit("wings.nest.create", "nest", "ok", { id, name });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (e) {
    return err((e as Error).message);
  }
}

export async function PATCH(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const body = (await req.json().catch(() => ({}))) as {
    id?: number;
    name?: string;
    description?: string;
    egg_id?: number;
    nest_id?: number | null;
  };

  // Pindahkan egg antar-nest.
  if (body.egg_id !== undefined) {
    const eggId = Number(body.egg_id);
    if (!Number.isInteger(eggId)) return err("egg_id wajib");
    const nestId = body.nest_id === null || body.nest_id === undefined ? null : Number(body.nest_id);
    if (!dbSetEggNest(eggId, nestId)) return err("egg tidak ada", 404);
    audit("wings.egg.nest", "egg", "ok", { egg: eggId, nest: nestId });
    return NextResponse.json({ ok: true });
  }

  const id = Number(body.id);
  if (!Number.isInteger(id)) return err("id wajib");
  const sets: string[] = [];
  const args: (string | number)[] = [];
  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (!NAME_RE.test(name)) return err("nama nest tidak valid");
    sets.push("name = ?");
    args.push(name);
  }
  if (body.description !== undefined) {
    sets.push("description = ?");
    args.push(String(body.description).trim());
  }
  if (!sets.length) return err("tidak ada yang diubah");
  args.push(id);
  getDb().prepare(`UPDATE nests SET ${sets.join(", ")} WHERE id = ?`).run(...args);
  audit("wings.nest.update", "nest", "ok", { id });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id)) return err("id wajib");
  const r = dbDeleteNest(id);
  if (!r.ok) return err(r.reason ?? "gagal menghapus", 409);
  audit("wings.nest.delete", "nest", "ok", { id });
  return NextResponse.json({ ok: true });
}
