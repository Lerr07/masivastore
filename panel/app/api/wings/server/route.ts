// GET   /api/wings/server?uuid=... — detail satu server (baris panel + egg).
// PATCH /api/wings/server {uuid, name?, image?, memory_mb?, disk_mb?, cpu_percent?, startup?, env?, allocation_port?}
//       owner saja. Setelah simpan, config di-sync ke Wings (wingsSyncServer)
//       supaya start berikutnya memakai nilai baru.

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbFindWingsServer, dbGetNode, dbUpdateWingsServer, dbUsedPublicPorts, serverAddress } from "@/lib/wings-db";
import { canAccess, canWrite, isOwner } from "@/lib/access";
import { wingsReinstallServer, wingsSyncServer } from "@/lib/wings-client";
import { loaderOf, softwareOf } from "@/lib/mcKind";
import { listVersions } from "@/lib/mcVersions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

/** Kunci env yang menyimpan versi MC di egg (Paper: MINECRAFT_VERSION, Bedrock: BEDROCK_VERSION). */
function versionKeyOf(env: Record<string, string>): string {
  for (const k of ["MC_VERSION", "MINECRAFT_VERSION", "SERVER_VERSION", "BEDROCK_VERSION", "VERSION"]) {
    if (k in env) return k;
  }
  return "MINECRAFT_VERSION";
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const url = new URL(req.url);
  const uuid = url.searchParams.get("uuid");
  if (!uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);

  // ?op=versions — daftar versi MC yang bisa dipasang untuk software egg ini.
  if (url.searchParams.get("op") === "versions") {
    const software = softwareOf(`${srv.egg.name} ${srv.image}`);
    try {
      return NextResponse.json({ software, versions: await listVersions(software) });
    } catch (e) {
      return err((e as Error).message, 502);
    }
  }

  const hay = `${srv.egg.name} ${srv.name} ${srv.image}`;
  const hit = loaderOf(hay);
  const vKey = versionKeyOf(srv.env ?? {});
  // Alamat yang diketik pemain: subdomain server bila ada, kalau tidak host
  // publik node (domain yang diisi di tab Node), dengan port publik/NAT.
  const addr = serverAddress(srv);
  // can_manage = boleh ubah alokasi/startup/versi/hapus (admin saja).
  return NextResponse.json({
    ...srv,
    address: `${addr.host}:${addr.port}`,
    kind: hit?.kind ?? null,
    kind_dir: hit?.dir ?? null,
    software: softwareOf(hay),
    version_key: vKey,
    mc_version: (srv.env ?? {})[vKey] ?? "",
    node_id: srv.node_id,
    node: dbGetNode(srv.node_id ?? 1)?.name ?? "—",
    hostname: serverAddress(srv).hostname,
    can_manage: isOwner(me),
    can_write: canWrite(me, srv),
  });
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
    public_port?: number | null;
    // Ganti versi MC: tulis env versi lalu jalankan reinstall egg.
    mc_version?: string;
    reinstall?: boolean;
  };
  if (!body.uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(body.uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);

  // Klien boleh mengganti nama & deskripsi server miliknya (rename di header),
  // dan mengganti versi MC (tab Versi). Semua kunci lain — image, RAM, port,
  // startup, env — tetap admin saja.
  const mkeys = ["uuid", "name", "description", "mc_version", "reinstall"];
  const onlyMeta = Object.keys(body).every((k) => mkeys.includes(k));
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
  if (body.public_port !== undefined) {
    // null/0 = tidak ada NAT, pemain memakai allocation_port.
    const raw = body.public_port;
    if (raw === null || raw === 0) {
      patch.public_port = null;
    } else {
      const p = Math.floor(Number(raw));
      if (!Number.isFinite(p) || p < 1 || p > 65535) return err("port publik harus 1–65535");
      const used = dbUsedPublicPorts(body.uuid, srv.node_id);
      if (used.includes(p)) return err(`port publik ${p} sudah dipakai server lain`);
      patch.public_port = p;
    }
  }
  if (typeof body.mc_version === "string" && body.mc_version.trim()) {
    const raw = body.mc_version.trim();
    // Versi MC selalu angka bertitik (1.21.4, 1.21.100.20); tolak isian aneh
    // karena nilai ini masuk ke command line container.
    if (!/^\d+(\.\d+){1,3}$/.test(raw)) return err("versi MC tidak valid");
    patch.env = { ...(patch.env ?? srv.env ?? {}), [versionKeyOf(srv.env ?? {})]: raw };
  }

  dbUpdateWingsServer(body.uuid, patch);
  // Beritahu Wings config berubah (start berikutnya memakai nilai baru).
  try {
    await wingsSyncServer(srv.node_id, body.uuid);
  } catch {
    /* Wings mungkin offline; baris panel tetap sumber kebenaran */
  }

  // Ganti versi = install ulang jar. Dunia & plugin tidak disentuh script egg.
  let reinstalling = false;
  if (body.reinstall) {
    try {
      await wingsReinstallServer(srv.node_id, body.uuid);
      reinstalling = true;
    } catch (e) {
      audit("wings.server.reinstall", body.uuid, "gagal", { error: (e as Error).message });
      return NextResponse.json({ ok: true, reinstalling: false, warning: `config tersimpan, reinstall gagal: ${(e as Error).message}` });
    }
  }
  audit(renaming ? "wings.server.rename" : "wings.server.update", body.uuid, "ok", { ...patch, reinstalling });
  return NextResponse.json({ ok: true, reinstalling });
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, Math.floor(n)));
}
