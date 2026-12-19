// GET  /api/wings/eggs — daftar egg (bisa disaring ?nest=<id>|none).
// POST /api/wings/eggs — impor egg JSON (Pterodactyl PTDL_v2).

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbInsertEgg, dbListEggs, dbListNests } from "@/lib/wings-db";
import type { Egg } from "@/lib/wings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const q = new URL(req.url).searchParams.get("nest");
  const nestId = q === null ? undefined : q === "none" ? null : Number(q);
  if (nestId !== undefined && nestId !== null && !Number.isInteger(nestId)) {
    return NextResponse.json({ error: "nest tidak valid" }, { status: 400 });
  }
  const nests = new Map(dbListNests().map((n) => [n.id, n.name] as const));
  return NextResponse.json(
    dbListEggs(nestId).map((e) => ({
      id: e.id,
      uuid: e.uuid,
      name: e.name,
      nest_id: e.nest_id,
      nest: e.nest_id ? (nests.get(e.nest_id) ?? null) : null,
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
  const raw = (await req.json().catch(() => null)) as (Egg & { url?: string; nest_id?: number }) | null;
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
  // nest_id dari body menentukan pengelompokan; kosong = biarkan tanpa nest.
  const nestId = Number(raw?.nest_id);
  const id = dbInsertEgg(egg, Number.isInteger(nestId) && nestId > 0 ? nestId : null);
  audit("wings.egg.import", "egg", "ok", { id, name: egg.name, nest: nestId || null });
  return NextResponse.json({ id }, { status: 201 });
}
