// GET   /api/wings/server?uuid=... — detail satu server (baris panel + egg).
// PATCH /api/wings/server {uuid, name?, image?, memory_mb?, disk_mb?, cpu_percent?, startup?, env?, allocation_port?}
//       owner saja. Setelah simpan, config di-sync ke Wings (wingsSyncServer)
//       supaya start berikutnya memakai nilai baru.

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbFindWingsServer, dbUpdateWingsServer } from "@/lib/wings-db";
import { canAccess, canWrite, isOwner } from "@/lib/access";
import { wingsSyncServer } from "@/lib/wings-client";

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
  // can_manage = boleh ubah alokasi/startup/hapus (admin saja).
  return NextResponse.json({ ...srv, can_manage: isOwner(me) });
}

export async function PATCH(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as {
    uuid?: string;
    name?: string;
    description?: string | null;
    image?: string;
    memory_mb?: number;
    domain?: string | null;
    disk_mb?: number;
    cpu_percent?: number;
    startup?: string;
    env?: Record<string, string>;
    allocation_port?: number;
  };
  if (!body.uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(body.uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);

  // Klien boleh mengganti nama & deskripsi server miliknya (rename di header).
  // Semua kunci lain — image, RAM, port, startup, env — tetap admin saja.
  const onlyMeta = Object.keys(body).every((k) => k === "uuid" || k === "name" || k === "description");
  if (!isOwner(me) && !(onlyMeta && canWrite(me, srv))) {
    return err("hanya owner — klien hanya bisa mengganti nama & deskripsi", 403);
  }

  const patch: Parameters<typeof dbUpdateWingsServer>[1] = {};
  const renaming = typeof body.name === "string" && body.name.trim() && body.name.trim() !== srv.name;
  if (typeof body.name === "string" && body.name.trim()) patch.name = body.name.trim();
  if (body.description !== undefined) patch.description = body.description;
  if (typeof body.image === "string" && body.image.trim()) patch.image = body.image.trim();
  if (typeof body.memory_mb === "number") patch.memory_mb = clamp(body.memory_mb, 64, 16384);
  if (typeof body.disk_mb === "number") patch.disk_mb = Math.max(0, Math.floor(body.disk_mb));
  if (typeof body.cpu_percent === "number") patch.cpu_percent = Math.max(0, Math.floor(body.cpu_percent));
  if (typeof body.startup === "string") patch.startup = body.startup.trim() || null;
  if (body.env && typeof body.env === "object") patch.env = body.env;
  if (body.domain !== undefined) {
    const d = typeof body.domain === "string" ? body.domain.trim().toLowerCase() : "";
    if (d && !/^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)*$/.test(d)) return err("domain tidak valid");
    patch.domain = d || null;
  }
  if (typeof body.allocation_port === "number") {
    const p = Math.floor(body.allocation_port);
    if (p < 1 || p > 65535) return err("port harus 1–65535");
    patch.allocation_port = p;
  }

  dbUpdateWingsServer(body.uuid, patch);
  // Beritahu Wings config berubah (start berikutnya memakai nilai baru).
  try {
    await wingsSyncServer(body.uuid);
  } catch {
    /* Wings mungkin offline; baris panel tetap sumber kebenaran */
  }
  audit(renaming ? "wings.server.rename" : "wings.server.update", body.uuid, "ok", patch);
  return NextResponse.json({ ok: true });
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, Math.floor(n)));
}
