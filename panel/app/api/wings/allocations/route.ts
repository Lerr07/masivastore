// Alokasi port per server — padanan tab "Network" Pterodactyl.
//
//   GET    /api/wings/allocations?uuid=…      → port utama + port tambahan + port bebas
//   POST   /api/wings/allocations  {uuid, port?} → ikat satu port bebas jadi port tambahan
//   DELETE /api/wings/allocations?uuid=…&port=…  → lepas port tambahan (tidak bisa port utama)
//
// Sumber kebenaran tetap kolam `node_ports` milik node: port tambahan = baris
// kolam yang `server_uuid` = server ini selain port utama. Wings memetakannya
// ke container lewat `allocations.mappings` di buildSettings().

import { NextResponse, type NextRequest } from "next/server";
import { requireUser, type Session } from "@/lib/auth";
import { audit } from "@/lib/db";
import {
  dbBindNodePort,
  dbFindWingsServer,
  dbGetNode,
  dbListNodePorts,
  dbLocalNode,
  dbUpdateWingsServer,
} from "@/lib/wings-db";
import { canAccess, isOwner } from "@/lib/access";
import { wingsSyncServer } from "@/lib/wings-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

type Alloc = { port: number; public_port: number | null; note: string | null; primary: boolean };

function shape(srv: { allocation_port: number; extra_ports: number[]; public_port: number | null }, nodeId: number) {
  const pool = dbListNodePorts(nodeId);
  const byPort = new Map(pool.map((p) => [p.port, p] as const));
  // Port utama selalu tampil walau belum terdaftar di kolam (server lama dibuat
  // sebelum kolam ada). Padanan NAT-nya diambil dari baris server.
  const allocations: Alloc[] = [
    {
      port: srv.allocation_port,
      public_port: byPort.get(srv.allocation_port)?.public_port ?? srv.public_port,
      note: byPort.get(srv.allocation_port)?.note ?? null,
      primary: true,
    },
    ...srv.extra_ports.map((p) => ({
      port: p,
      public_port: byPort.get(p)?.public_port ?? null,
      note: byPort.get(p)?.note ?? null,
      primary: false,
    })),
  ].sort((a, b) => Number(b.primary) - Number(a.primary) || a.port - b.port);

  const free = pool
    .filter((p) => !p.server_uuid && p.port !== srv.allocation_port && !srv.extra_ports.includes(p.port))
    .map((p) => ({ port: p.port, public_port: p.public_port, note: p.note }));
  return { allocations, free, node_id: nodeId };
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const uuid = new URL(req.url).searchParams.get("uuid");
  if (!uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);

  const nodeId = srv.node_id ?? dbLocalNode()?.id ?? 1;
  const body = shape(srv, nodeId);
  // Port bebas hanya berguna buat yang boleh menambah alokasi.
  return NextResponse.json({
    ...body,
    free: isOwner(me) ? body.free : [],
    node: dbGetNode(nodeId)?.name ?? "—",
    can_manage: isOwner(me),
  });
}

async function apply(who: Session, uuid: string, extra: number[]) {
  const srv = dbFindWingsServer(uuid)!;
  const nodeId = srv.node_id ?? dbLocalNode()?.id ?? 1;
  dbUpdateWingsServer(uuid, { extra_ports: extra });
  try {
    await wingsSyncServer(nodeId, uuid);
  } catch {
    /* Wings offline: baris panel tetap sumber kebenaran, sync saat start */
  }
  return { ...shape({ ...srv, extra_ports: extra }, nodeId), node: dbGetNode(nodeId)?.name ?? "—", can_manage: isOwner(who) };
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as { uuid?: string; port?: number };
  if (!body.uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(body.uuid);
  if (!srv) return err("server tidak ada", 404);
  // Alokasi port = urusan admin (kolam node). Klien hanya melihat.
  if (!isOwner(me)) return err("hanya admin yang boleh mengubah alokasi port", 403);

  const nodeId = srv.node_id ?? dbLocalNode()?.id ?? 1;
  const pool = dbListNodePorts(nodeId);
  const wanted = body.port ? Math.floor(Number(body.port)) : 0;
  const slot = wanted ? pool.find((p) => p.port === wanted) : pool.find((p) => !p.server_uuid);

  if (wanted && !slot) return err(`port ${wanted} tidak ada di kolam node ini`, 404);
  if (!slot) return err("kolam port node habis — tambahkan alokasi di halaman Node", 409);
  if (slot.server_uuid === srv.uuid) return err(`port ${slot.port} sudah jadi alokasi server ini`, 409);
  if (slot.server_uuid) return err(`port ${slot.port} dipakai server lain`, 409);
  if (slot.port === srv.allocation_port) return err("port itu sudah jadi port utama", 409);

  const extra = [...new Set([...srv.extra_ports, slot.port])];
  dbBindNodePort(nodeId, slot.port, srv.uuid);
  const out = await apply(me, srv.uuid, extra);
  audit("wings.server.alloc.add", srv.uuid, "ok", { port: slot.port, public: slot.public_port });
  return NextResponse.json({ ok: true, ...out }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const url = new URL(req.url);
  const uuid = url.searchParams.get("uuid");
  if (!uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);
  // Alokasi port = urusan admin (kolam node). Klien hanya melihat — periksa
  // peran sebelum parameter supaya klien selalu dapat 403, bukan error input.
  if (!isOwner(me)) return err("hanya admin yang boleh mengubah alokasi port", 403);
  const port = Math.floor(Number(url.searchParams.get("port")));
  if (!port) return err("port wajib");
  if (port === srv.allocation_port) return err("port utama tidak bisa dilepas — pakai port lain atau hapus server", 409);
  if (!srv.extra_ports.includes(port)) return err("port itu bukan alokasi tambahan server ini", 404);

  const nodeId = srv.node_id ?? dbLocalNode()?.id ?? 1;
  dbBindNodePort(nodeId, port, null);
  const out = await apply(me, uuid, srv.extra_ports.filter((p) => p !== port));
  audit("wings.server.alloc.remove", uuid, "ok", { port });
  return NextResponse.json({ ok: true, ...out });
}
