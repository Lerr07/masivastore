// GET /api/wings/files — file manager server Wings.
//   ?uuid=...&op=list&path=
//   ?uuid=...&op=read&path=
//   ?uuid=...&op=download&path=
// POST /api/wings/files — op: write|mkdir|rename|delete|upload|zip|unzip
//
// Node lokal: panel membaca volume di filesystem sendiri. Node remote: volume
// di-mount lewat sshfs (/mnt/wings-node<id>) saat operasi pertama.

import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbFindWingsServer, dbGetNode, dbLocalNode } from "@/lib/wings-db";
import { canAccess, canWrite } from "@/lib/access";
import {
  ensureVolumeRoot,
  listDir,
  readText,
  relFrom,
  safeJoin,
  unzipTo,
  volumeDir,
  volumeRootFor,
  withWritable,
  zipEntries,
  MAX_FILE_BYTES,
} from "@/lib/volume";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

async function guard(uuid: string | null, me: Parameters<typeof canAccess>[0]) {
  if (!uuid) return { error: err("uuid wajib") };
  const srv = dbFindWingsServer(uuid);
  if (!srv) return { error: err("server tidak ada", 404) };
  if (!canAccess(me, srv)) return { error: err("bukan server Anda", 403) };
  const localId = dbLocalNode()?.id ?? 1;
  const nodeId = srv.node_id ?? localId;
  const root = volumeRootFor(nodeId, localId);
  const sshPort = nodeId === localId ? null : (dbGetNode(nodeId)?.ssh_port ?? null);
  try {
    await ensureVolumeRoot(root, nodeId, sshPort);
    return { uuid, root, volume: volumeDir(uuid, root), canWrite: canWrite(me, srv), nodeId };
  } catch (e) {
    return { error: err((e as Error).message, 503) };
  }
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const url = new URL(req.url);
  const g = await guard(url.searchParams.get("uuid"), me);
  if ("error" in g) return g.error;
  const op = url.searchParams.get("op") ?? "list";
  const rel = url.searchParams.get("path") ?? "";
  try {
    if (op === "list") {
      return NextResponse.json(await listDir(g.volume, rel));
    }
    if (op === "read") {
      return NextResponse.json(await readText(g.volume, rel));
    }
    if (op === "download") {
      const p = safeJoin(g.volume, rel);
      const st = await fs.stat(p);
      if (st.isDirectory()) return err("direktori tidak bisa diunduh");
      const buf = await fs.readFile(p);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Length": String(buf.length),
          // Tanpa ini browser hanya tahu ukuran setelah unduhan selesai, jadi
          // dock proses tidak bisa menampilkan persen yang benar.
          "Content-Disposition": `attachment; filename="${path.basename(p)}"`,
        },
      });
    }
    return err("op tidak dikenal");
  } catch (e) {
    const msg = (e as Error).message;
    return err(msg === "ENOENT" ? "tidak ditemukan" : msg, 404);
  }
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as {
    uuid?: string;
    op?: string;
    path?: string;
    to?: string;
    content?: string;
  };
  const g = await guard(body.uuid ?? null, me);
  if ("error" in g) return g.error;
  if (!g.canWrite) return err("akses Anda hanya baca di server ini", 403);
  const rel = body.path ?? "";
  const root = g.root;
  try {
    switch (body.op) {
      case "write": {
        if (typeof body.content !== "string") return err("content wajib");
        if (Buffer.byteLength(body.content) > MAX_FILE_BYTES) return err("file terlalu besar");
        const p = safeJoin(g.volume, rel);
        if (!rel) return err("path wajib");
        const text = body.content;
        await withWritable(
          g.uuid,
          async () => {
            await fs.mkdir(path.dirname(p), { recursive: true });
            await fs.writeFile(p, text, "utf8");
          },
          root,
        );
        audit("wings.files.write", g.uuid, "ok", { path: rel });
        return NextResponse.json({ ok: true });
      }
      case "mkdir": {
        if (!rel) return err("nama wajib");
        await withWritable(g.uuid, () => fs.mkdir(safeJoin(g.volume, rel), { recursive: true }), root);
        return NextResponse.json({ ok: true });
      }
      case "rename": {
        if (!rel || !body.to) return err("path dan to wajib");
        const from = safeJoin(g.volume, rel);
        const to = safeJoin(g.volume, body.to);
        await withWritable(
          g.uuid,
          async () => {
            await fs.mkdir(path.dirname(to), { recursive: true });
            await fs.rename(from, to);
          },
          root,
        );
        return NextResponse.json({ ok: true });
      }
      case "delete": {
        if (!rel) return err("path wajib");
        const p = safeJoin(g.volume, rel);
        // Jangan biarkan direktori kosong-via-rm abal: tolak akar volume.
        if (relFrom(g.volume, p) === "") return err("akar volume tidak bisa dihapus");
        await withWritable(g.uuid, () => fs.rm(p, { recursive: true, force: true }), root);
        audit("wings.files.delete", g.uuid, "ok", { path: rel });
        return NextResponse.json({ ok: true });
      }
      case "upload": {
        // content base64 — panel ini kecil, tanpa multipart.
        const b64 = (body as { content?: string }).content ?? "";
        const buf = Buffer.from(b64, "base64");
        if (buf.length > 50 * 1024 * 1024) return err("berkas > 50 MB");
        const p = safeJoin(g.volume, rel);
        await withWritable(
          g.uuid,
          async () => {
            await fs.mkdir(path.dirname(p), { recursive: true });
            await fs.writeFile(p, buf);
          },
          root,
        );
        return NextResponse.json({ ok: true });
      }
      case "zip": {
        // `paths` = entri yang dipilih di folder aktif; `out` = nama arsip.
        const b = body as { paths?: string[]; out?: string };
        if (!Array.isArray(b.paths) || !b.paths.length) return err("pilih dulu berkas/folder");
        if (!b.out) return err("nama arsip wajib");
        const r = await zipEntries(g.uuid, b.paths, b.out, root);
        audit("wings.files.zip", g.uuid, "ok", r);
        return NextResponse.json({ ok: true, ...r });
      }
      case "unzip": {
        const b = body as { dest?: string };
        if (!rel) return err("path wajib");
        const dest = b.dest ?? rel.replace(/\.zip$/i, "");
        const r = await unzipTo(g.uuid, rel, dest, root);
        audit("wings.files.unzip", g.uuid, "ok", { rel, dest, ...r });
        return NextResponse.json({ ok: true, dest, ...r });
      }
      default:
        return err("op tidak dikenal: " + (body.op ?? "(kosong)"));
    }
  } catch (e) {
    return err((e as Error).message);
  }
}
