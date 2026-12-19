// GET    /api/wings/locations            — daftar lokasi + jumlah node
// POST   /api/wings/locations            — buat lokasi {short, description}
// PATCH  /api/wings/locations            — ubah {id, short?, description?}
// DELETE /api/wings/locations?id=        — hapus (harus kosong dari node)
//
// Admin harus membuat lokasi dulu sebelum menambah node — sama seperti
// Pterodactyl, supaya node selalu punya tempat yang jelas di UI.

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbDeleteLocation, dbInsertLocation, dbListLocations, dbUpdateLocation } from "@/lib/wings-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const SHORT_RE = /^[A-Za-z0-9 ._-]{1,60}$/;

export async function GET() {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  return NextResponse.json(dbListLocations());
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const body = (await req.json().catch(() => ({}))) as { short?: string; description?: string };
  const short = String(body.short ?? "").trim();
  if (!SHORT_RE.test(short)) return err("nama lokasi tidak valid (huruf, angka, spasi, . _ -)");
  try {
    const id = dbInsertLocation(short, String(body.description ?? "").trim());
    audit("wings.location.create", "location", "ok", { id, short });
    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (e) {
    return err((e as Error).message);
  }
}

export async function PATCH(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const body = (await req.json().catch(() => ({}))) as { id?: number; short?: string; description?: string };
  const id = Number(body.id);
  if (!Number.isInteger(id)) return err("id wajib");
  const patch: { short?: string; description?: string } = {};
  if (body.short !== undefined) {
    const short = String(body.short).trim();
    if (!SHORT_RE.test(short)) return err("nama lokasi tidak valid");
    patch.short = short;
  }
  if (body.description !== undefined) patch.description = String(body.description).trim();
  try {
    if (!dbUpdateLocation(id, patch)) return err("tidak ada yang diubah");
    audit("wings.location.update", "location", "ok", { id, ...patch });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return err((e as Error).message);
  }
}

export async function DELETE(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id)) return err("id wajib");
  const r = dbDeleteLocation(id);
  if (!r.ok) return err(r.reason ?? "gagal menghapus", 409);
  audit("wings.location.delete", "location", "ok", { id });
  return NextResponse.json({ ok: true });
}
