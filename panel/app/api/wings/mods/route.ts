// GET  /api/wings/mods?uuid=...                    → {target, installed}
// GET  /api/wings/mods?uuid=...&q=...&kind=&loader=&mc=  → hasil pencarian Modrinth
// POST /api/wings/mods {uuid, op:"install", slug, loader?, mc?}
// POST /api/wings/mods {uuid, op:"delete", file}
//
// Panel memanggil Modrinth sendiri dan menulis jar ke volume Wings —
// tidak lewat agent/Wings karena keduanya tidak tahu soal mod.

import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbFindWingsServer, dbGetNode, dbLocalNode } from "@/lib/wings-db";
import { canAccess } from "@/lib/access";
import { checkUpdates, downloadTo, installed, modsTarget, pickVersion, popular, search, type ModKind } from "@/lib/modrinth";
import { ensureVolumeRoot, safeJoin, volumeDir, volumeRootFor, withWritable } from "@/lib/volume";

/** Akar volume node tempat server ini berjalan (lokal atau mount sshfs). */
async function rootOf(nodeId: number | null): Promise<string> {
  const localId = dbLocalNode()?.id ?? 1;
  const nid = nodeId ?? localId;
  const root = volumeRootFor(nid, localId);
  await ensureVolumeRoot(root, nid, nid === localId ? null : (dbGetNode(nid)?.ssh_port ?? null));
  return root;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const url = new URL(req.url);
  const uuid = url.searchParams.get("uuid");
  if (!uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);

  const target = modsTarget(srv);
  const q = url.searchParams.get("q");

  // ?op=popular — katalog "sering dipakai" dengan paginasi (?page=1..N).
  if (url.searchParams.get("op") === "popular") {
    const kind = (url.searchParams.get("kind") as ModKind | null) ?? (target.ok ? target.kind : "plugin");
    const loader = url.searchParams.get("loader") ?? (target.ok ? target.loader : null);
    const mc = url.searchParams.get("mc") ?? (target.ok ? target.mc : null);
    const limit = Math.min(20, Math.max(1, Number(url.searchParams.get("limit") ?? 10) || 10));
    const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
    try {
      const r = await popular({ kind, loader, mc, limit, offset: (page - 1) * limit });
      return NextResponse.json({ page, limit, ...r });
    } catch (e) {
      return err((e as Error).message, 502);
    }
  }

  // ?op=updates — cek versi terbaru semua jar (mahal: 1–2 request Modrinth per
  // berkas), jadi hanya saat diminta, bukan otomatis tiap buka tab.
  // Diperiksa SEBELUM cabang daftar, karena permintaan ini tidak membawa `q`.
  if (url.searchParams.get("op") === "updates") {
    if (!target.ok) return NextResponse.json({ target, updates: [] });
    const dir = path.join(volumeDir(uuid, await rootOf(srv.node_id)), target.dir);
    try {
      return NextResponse.json({ updates: await checkUpdates(dir, target.loader, target.mc) });
    } catch (e) {
      return err((e as Error).message, 502);
    }
  }

  if (!q) {
    if (!target.ok) return NextResponse.json({ target, installed: [] });
    const dir = path.join(volumeDir(uuid, await rootOf(srv.node_id)), target.dir);
    return NextResponse.json({ target, installed: await installed(dir) });
  }

  // Pencarian: loader/mc dari egg, bisa ditimpa lewat query.
  const kind = (url.searchParams.get("kind") as ModKind | null) ?? (target.ok ? target.kind : "plugin");
  const loader = url.searchParams.get("loader") ?? (target.ok ? target.loader : null);
  const mc = url.searchParams.get("mc") ?? (target.ok ? target.mc : null);
  try {
    return NextResponse.json({ hits: await search({ q, kind, loader, mc }) });
  } catch (e) {
    return err((e as Error).message, 502);
  }
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as {
    uuid?: string;
    op?: string;
    slug?: string;
    file?: string;
    loader?: string;
    mc?: string;
  };
  if (!body.uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(body.uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);

  const target = modsTarget(srv);
  if (!target.ok) return err(target.reason, 409);
  const root = await rootOf(srv.node_id);
  const dir = path.join(volumeDir(body.uuid, root), target.dir);

  try {
    if (body.op === "install") {
      if (!body.slug) return err("slug wajib");
      const loader = body.loader ?? target.loader;
      const mc = body.mc ?? target.mc;
      const version = await pickVersion(body.slug, loader, mc);
      const out = await withWritable(body.uuid, () => downloadTo(version, dir), root);
      audit("wings.mods.install", body.uuid, "ok", { slug: body.slug, file: out.file, version: version.version_number });
      return NextResponse.json({ ok: true, ...out, version: version.version_number });
    }
    if (body.op === "delete") {
      if (!body.file) return err("file wajib");
      const p = safeJoin(dir, body.file);
      if (!/\.(jar|zip)$/i.test(p)) return err("hanya .jar/.zip yang bisa dihapus di sini");
      await withWritable(body.uuid, () => fs.unlink(p), root);
      audit("wings.mods.delete", body.uuid, "ok", { file: body.file });
      return NextResponse.json({ ok: true });
    }
    if (body.op === "update") {
      // Ganti satu jar lama dengan versi terbaru: unduh dulu ke berkas .tmp,
      // baru hapus yang lama. Kalau unduhan gagal, server tetap punya jar lama.
      if (!body.slug) return err("slug wajib");
      if (!body.file) return err("file wajib");
      const version = await pickVersion(body.slug, body.loader ?? target.loader, body.mc ?? target.mc);
      const out = await withWritable(body.uuid, () => downloadTo(version, dir), root);
      const old = safeJoin(dir, body.file);
      if (out.file !== body.file && /\.jar$/i.test(old)) await withWritable(body.uuid, () => fs.rm(old, { force: true }), root);
      audit("wings.mods.update", body.uuid, "ok", { from: body.file, to: out.file, version: version.version_number });
      return NextResponse.json({ ok: true, ...out, version: version.version_number });
    }
    return err("op tidak dikenal");
  } catch (e) {
    audit("wings.mods." + (body.op ?? "?"), body.uuid, "gagal", { error: (e as Error).message });
    return err((e as Error).message, 502);
  }
}
