// Backup server Wings. Wings build ini tidak punya endpoint backup,
// jadi panel men-tar volume langsung lewat skrip sudo terbatas.
//   GET    /api/wings/backups?uuid=...            → daftar
//   POST   /api/wings/backups  {uuid,name?}        → buat
//   POST   /api/wings/backups  {uuid,op:"restore",file}
//   DELETE /api/wings/backups?uuid=...&file=...

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbFindWingsServer } from "@/lib/wings-db";
import { canAccess, isOwner } from "@/lib/access";
import { backupUsage, createBackup, deleteBackup, listBackups, readBackup, restoreBackup } from "@/lib/volume";

// Kuota backup per server. Wings aslinya pakai kuota global per node; panel ini
// satu node, jadi angka tetap + bisa dinaikkan lewat env kalau perlu.
const BACKUP_QUOTA_BYTES = Number(process.env.BACKUP_QUOTA_MB ?? 2048) * 1024 * 1024;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

// null = tidak ada; "denied" = ada tapi bukan milik pemanggil.
function srv(uuid: string | null, me: Parameters<typeof canAccess>[0]) {
  if (!uuid) return null;
  const s = dbFindWingsServer(uuid);
  if (!s) return null;
  if (!canAccess(me, s)) return "denied" as const;
  return s;
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const url = new URL(req.url);
  const uuid = url.searchParams.get("uuid");
  const op = url.searchParams.get("op");
  const s = srv(uuid, me);
  if (s === "denied") return err("bukan server Anda", 403);
  if (!s) return err("server tidak ada", 404);
  try {
    if (op === "usage") {
      // Kuota: pakai nilai yang benar-benar ada di disk, bukan angka karangan.
      const used = await backupUsage(uuid!);
      return NextResponse.json({ used, limit: BACKUP_QUOTA_BYTES, count: (await listBackups(uuid!)).length });
    }
    if (op === "download") {
      const file = url.searchParams.get("file") ?? "";
      if (!confirmRestoreNote(file)) return err("nama backup tidak sah");
      const buf = await readBackup(uuid!, file);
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
    return NextResponse.json(await listBackups(uuid!));
  } catch (e) {
    return err((e as Error).message, 500);
  }
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as { uuid?: string; name?: string; op?: string; file?: string };
  const s = srv(body.uuid ?? null, me);
  if (s === "denied") return err("bukan server Anda", 403);
  if (!s) return err("server tidak ada", 404);
  try {
    if (body.op === "restore") {
      // Restore menimpa seluruh volume — admin saja.
      if (!isOwner(me)) return err("restore hanya untuk admin", 403);
      if (!body.file) return err("file wajib");
      if (!confirmRestoreNote(body.file)) return err("nama backup tidak sah");
      await restoreBackup(body.uuid!, body.file);
      audit("wings.backup.restore", body.uuid!, "ok", { file: body.file });
      return NextResponse.json({ ok: true });
    }
    const file = await createBackup(body.uuid!, body.name?.trim() || undefined);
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
  const s = srv(uuid, me);
  if (s === "denied") return err("bukan server Anda", 403);
  if (!s) return err("server tidak ada", 404);
  if (!file) return err("file wajib");
  try {
    await deleteBackup(uuid!, file);
    audit("wings.backup.delete", uuid!, "ok", { file });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return err((e as Error).message, 500);
  }
}

function confirmRestoreNote(file: string): boolean {
  return /^[A-Za-z0-9._-]+\.tar\.gz$/.test(file);
}
