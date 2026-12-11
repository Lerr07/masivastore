// GET  /api/wings/eggs — daftar egg.
// POST /api/wings/eggs — impor egg JSON (Pterodactyl PTDL_v2).

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { dbInsertEgg, dbListEggs } from "@/lib/wings-db";
import type { Egg } from "@/lib/wings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  return NextResponse.json(
    dbListEggs().map((e) => ({
      id: e.id,
      uuid: e.uuid,
      name: e.name,
      images: e.json.docker_images ?? {},
      startup: e.json.startup ?? null,
      description: e.json.description ?? null,
      variables: Array.isArray(e.json.variables) ? e.json.variables.length : 0,
    })),
  );
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return NextResponse.json({ error: "hanya owner" }, { status: 403 });
  const raw = (await req.json().catch(() => null)) as (Egg & { url?: string }) | null;
  let egg: Egg | null = raw;
  if (raw && typeof raw.url === "string" && raw.url.trim()) {
    const url = raw.url.trim();
    if (!/^https?:\/\//i.test(url)) return NextResponse.json({ error: "URL harus http(s)" }, { status: 400 });
    const r = await fetch(url, { headers: { accept: "application/json" } }).catch(() => null);
    if (!r || !r.ok) return NextResponse.json({ error: `gagal ambil URL (${r ? r.status : "jaringan"})` }, { status: 400 });
    egg = (await r.json().catch(() => null)) as Egg | null;
  }
  if (!egg || typeof egg !== "object" || !egg.name || !egg.startup || !egg.docker_images) {
    return NextResponse.json({ error: "egg JSON tidak valid (butuh name, startup, docker_images)" }, { status: 400 });
  }
  const id = dbInsertEgg(egg);
  return NextResponse.json({ id }, { status: 201 });
}
