// Backup server Wings. Wings build ini tidak punya endpoint backup, jadi panel
// men-tar volume langsung lewat skrip sudo terbatas.
//   GET    /api/wings/backups?uuid=...            → daftar
//   POST   /api/wings/backups  {uuid,name?}        → buat
//   POST   /api/wings/backups  {uuid,op:"restore",file}
//   DELETE /api/wings/backups?uuid=...&file=...
//
// Volume node remote dibaca lewat mount sshfs (/mnt/wings-node<id>), jadi satu
// jalur kode bekerja untuk semua node.

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbFindWingsServer, dbGetNode, dbLocalNode } from "@/lib/wings-db";
import { canAccess, isOwner } from "@/lib/access";
import { backupUsage, createBackup, deleteBackup, listBackups, readBackup, restoreBackup } from "@/lib/volume";
import { ensureVolumeRoot, volumeRootFor } from "@/lib/volume";

// Kuota backup per server. Wings aslinya pakai kuota global per node; panel ini
// memakai angka tetap + bisa dinaikkan lewat env kalau perlu.
const BACKUP_QUOTA_BYTES = Number(process.env.BACKUP_QUOTA_MB ?? 2048) * 1024 * 1024;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

/** null = tidak ada; "denied" = ada tapi bukan milik pemanggil. */
async function resolve(uuid: string | null, me: Parameters<typeof canAccess>[0]) {
  if (!uuid) return null;
  const s = dbFindWingsServer(uuid);
  if (!s) return null;
  if (!canAccess(me, s)) return "denied" as const;
  const localId = dbLocalNode()?.id ?? 1;
  const nodeId = s.node_id ?? localId;
  const root = volumeRootFor(nodeId, localId);
  const sshPort = nodeId === localId ? null : (dbGetNode(nodeId)?.ssh_port ?? null);
  // Mount dulu supaya skrip sudo punya direktori nyata untuk di-tar.
  await ensureVolumeRoot(root, nodeId, sshPort);
  return { srv: s, root };
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const url = new URL(req.url);
  const uuid = url.searchParams.get("uuid");
  const op = url.searchParams.get("op");
  const r = await resolve(uuid, me).catch((e) => err((e as Error).message, 503));
  if (r instanceof NextResponse) return r;
  if (r === "denied") return err("bukan server Anda", 403);
  if (!r) return err("server tidak ada", 404);
  try {
    if (op === "usage") {
      // Kuota: pakai nilai yang benar-benar ada di disk, bukan angka karangan.
      const used = await backupUsage(uuid!, r.root);
      return NextResponse.json({ used, limit: BACKUP_QUOTA_BYTES, count: (await listBackups(uuid!, r.root)).length });
    }
    if (op === "download") {
      const file = url.searchParams.get("file") ?? "";
      if (!validName(file)) return err("nama backup tidak sah");
      const buf = await readBackup(uuid!, file, r.root);
      audit("wings.backup.download", uuid!, "ok", { file, bytes: buf.length });
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/gzip",
          "Content-Length": String(buf.length),
          "Content-Disposition": `attachment; filename="${file}"`,
          "Cache-Control": "no-store",
        },
      });
    }
    return NextResponse.json(await listBackups(uuid!, r.root));
  } catch (e) {
    return err((e as Error).message, 500);
  }
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as { uuid?: string; name?: string; op?: string; file?: string };
  const r = await resolve(body.uuid ?? null, me).catch((e) => err((e as Error).message, 503));
  if (r instanceof NextResponse) return r;
  if (r === "denied") return err("bukan server Anda", 403);
  if (!r) return err("server tidak ada", 404);
  try {
    if (body.op === "restore") {
      // Restore menimpa seluruh volume — admin saja.
      if (!isOwner(me)) return err("restore hanya untuk admin", 403);
      if (!body.file) return err("file wajib");
      if (!validName(body.file)) return err("nama backup tidak sah");
      await restoreBackup(body.uuid!, body.file, r.root);
      audit("wings.backup.restore", body.uuid!, "ok", { file: body.file });
      return NextResponse.json({ ok: true });
    }
    const file = await createBackup(body.uuid!, body.name?.trim() || undefined, r.root);
    audit("wings.backup.create", body.uuid!, "ok", { file });
    return NextResponse.json({ ok: true, file });
  } catch (e) {
    return err((e as Error).message, 500);
  }
}

export async function DELETE(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const url = new URL(req.url);
  const uuid = url.searchParams.get("uuid");
  const file = url.searchParams.get("file");
  const r = await resolve(uuid, me).catch((e) => err((e as Error).message, 503));
  if (r instanceof NextResponse) return r;
  if (r === "denied") return err("bukan server Anda", 403);
  if (!r) return err("server tidak ada", 404);
  if (!file) return err("file wajib");
  if (!validName(file)) return err("nama backup tidak sah");
  try {
    await deleteBackup(uuid!, file, r.root);
    audit("wings.backup.delete", uuid!, "ok", { file });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return err((e as Error).message, 500);
  }
}

/** Nama backup datang dari klien dan masuk ke path — batasi ketat. */
function validName(file: string): boolean {
  return /^[A-Za-z0-9._-]+\.tar\.gz$/.test(file);
}
