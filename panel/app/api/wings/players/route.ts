// GET /api/wings/players?uuid=... — daftar pemain server Minecraft.
//
// Sumbernya berkas di volume server sendiri, bukan API Wings (Wings tak
// menyimpan daftar pemain):
//   usercache.json      → nama yang pernah masuk
//   ops.json            → operator
//   world/playerdata/*  → terakhir aktif (mtime berkas .dat)
//   logs/latest.log     → status online (joined/left setelah start terakhir)

import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { dbFindWingsServer, dbGetNode, dbLocalNode } from "@/lib/wings-db";
import { canAccess } from "@/lib/access";
import { ensureVolumeRoot, volumeDir, volumeRootFor } from "@/lib/volume";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Row = { name: string; uuid: string; online: boolean; op: boolean; last_seen: string | null };

async function json<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const uuid = new URL(req.url).searchParams.get("uuid");
  if (!uuid) return NextResponse.json({ error: "uuid wajib" }, { status: 400 });
  const srv = dbFindWingsServer(uuid);
  if (!srv) return NextResponse.json({ error: "server tidak ada" }, { status: 404 });
  if (!canAccess(me, srv)) return NextResponse.json({ error: "bukan server Anda" }, { status: 403 });

  const localId = dbLocalNode()?.id ?? 1;
  const nid = srv.node_id ?? localId;
  const root = volumeRootFor(nid, localId);
  try {
    await ensureVolumeRoot(root, nid, nid === localId ? null : (dbGetNode(nid)?.ssh_port ?? null));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 503 });
  }
  const vol = volumeDir(uuid, root);

  const cache = await json<Array<{ name: string; uuid: string }>>(path.join(vol, "usercache.json"), []);
  const ops = await json<Array<{ uuid: string; name: string }>>(path.join(vol, "ops.json"), []);
  const opSet = new Set(ops.map((o) => o.uuid));

  // Terakhir aktif: mtime berkas playerdata/<uuid>.dat
  const seen = new Map<string, string>();
  const dirs = ["world/playerdata", ...(await fs.readdir(path.join(vol, "world")).catch(() => []))
    .filter((n) => n.endsWith("_nether") || n.endsWith("_the_end"))
    .map((n) => `${n}/playerdata`)];
  for (const d of dirs) {
    const full = path.join(vol, d);
    for (const f of await fs.readdir(full).catch(() => [])) {
      if (!f.endsWith(".dat")) continue;
      const st = await fs.stat(path.join(full, f)).catch(() => null);
      if (!st) continue;
      const id = f.slice(0, -4);
      const iso = st.mtime.toISOString();
      if (!seen.has(id) || iso > (seen.get(id) ?? "")) seen.set(id, iso);
    }
  }

  // Online: nama yang join setelah "left"-nya terakhir di log berjalan.
  const online = new Set<string>();
  const log = await fs.readFile(path.join(vol, "logs/latest.log"), "utf8").catch(() => "");
  for (const line of log.split("\n")) {
    const j = /: (\w{1,16}) joined the game/.exec(line);
    if (j) online.add(j[1]);
    const l = /: (\w{1,16}) left the game/.exec(line);
    if (l) online.delete(l[1]);
  }

  const rows: Row[] = cache
    .map((c) => ({
      name: c.name,
      uuid: c.uuid,
      online: online.has(c.name),
      op: opSet.has(c.uuid),
      last_seen: seen.get(c.uuid) ?? null,
    }))
    .sort((a, b) => Number(b.online) - Number(a.online) || (b.last_seen ?? "").localeCompare(a.last_seen ?? ""));

  return NextResponse.json(
    { players: rows, online: rows.filter((r) => r.online).length },
    { headers: { "Cache-Control": "no-store" } },
  );
}
