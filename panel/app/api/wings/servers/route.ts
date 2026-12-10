// GET  /api/wings/servers        — daftar server Wings + state live
// POST /api/wings/servers        — buat server baru dari egg (ala Pterodactyl)
// PATCH/DELETE /api/wings/servers?uuid=... — power / hapus

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbGetEgg, dbGetNode, dbListNodes, dbInsertWingsServer, dbListWingsServers, dbFindWingsServer, dbDeleteWingsServer } from "@/lib/wings-db";
import { canAccess, canWrite, isOwner } from "@/lib/access";
import { renderStartup } from "@/lib/wings";
import { isSuspended } from "@/lib/billing";
import {
  wingsCreateServer,
  wingsDeleteServer,
  wingsPower,
  wingsServerState,
  wingsSyncServer,
  type WingsPowerAction,
} from "@/lib/wings-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_TIMEOUT_MS = 5_000;

export async function GET() {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  // Klien hanya melihat servernya sendiri; admin melihat semua.
  const servers = dbListWingsServers().filter((s) => canAccess(me, s));
  const nodeNames = new Map(dbListNodes().map((n) => [n.id, n.name] as const));
  const rows = await Promise.all(
    servers.map(async (srv) => {
      let state: string | null = null;
      try {
        const s = await Promise.race([
          wingsServerState(srv.node_id, srv.uuid),
          new Promise<null>((r) => setTimeout(() => r(null), STATE_TIMEOUT_MS)),
        ]);
        state = s ? s.state : null;
      } catch {
        state = null;
      }
      return {
        uuid: srv.uuid,
        name: srv.name,
        egg: srv.egg.name,
        image: srv.image,
        memory_mb: srv.memory_mb,
        allocation: `${srv.allocation_ip}:${srv.allocation_port}`,
        public_port: srv.public_port ?? null,
        state,
        install_status: srv.status,
        domain: srv.domain,
        owner_id: srv.owner_id,
        node_id: srv.node_id,
        node: nodeNames.get(srv.node_id ?? 1) ?? "—",
        can_manage: isOwner(me),
      };
    }),
  );
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return NextResponse.json({ error: "hanya owner" }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as {
    egg_id?: number;
    name?: string;
    memory_mb?: number;
    disk_mb?: number;
    cpu_percent?: number;
    port?: number;
    ip?: string;
    public_port?: number | null;
    node_id?: number | null;
    env?: Record<string, string>;
    image?: string;
    start?: boolean;
    skip_install?: boolean;
    owner_id?: number | null;
  };

  if (!body.egg_id || !body.name) return NextResponse.json({ error: "egg_id dan name wajib" }, { status: 400 });
  const egg = dbGetEgg(body.egg_id);
  if (!egg) return NextResponse.json({ error: "egg tidak ditemukan" }, { status: 404 });

  // Pilih image: yang diminta, atau yang pertama di egg.
  const images = Object.values(egg.json.docker_images ?? {});
  const image = body.image ?? images[0];
  if (!image) return NextResponse.json({ error: "egg tidak punya docker_images" }, { status: 400 });

  const memory = Math.max(256, Math.min(4096, body.memory_mb ?? 1024));
  const port = body.port ?? 0;
  if (!port) return NextResponse.json({ error: "port wajib (alokasi node)" }, { status: 400 });

  // Server baru masuk ke node yang diminta; kosong = node lokal.
  const nodeId = body.node_id ? Number(body.node_id) : null;
  if (nodeId && !dbGetNode(nodeId)) return NextResponse.json({ error: "node tidak ada" }, { status: 404 });

  const uuid = dbInsertWingsServer({
    egg_id: body.egg_id,
    name: body.name,
    image,
    memory_mb: memory,
    disk_mb: body.disk_mb ?? 0,
    cpu_percent: body.cpu_percent ?? 0,
    allocation_ip: body.ip ?? "0.0.0.0",
    allocation_port: port,
    node_id: nodeId,
    public_port: body.public_port ? Math.floor(body.public_port) : null,
    owner_id: body.owner_id ?? null,
    env: body.env ?? {},
    skip_install: Boolean(body.skip_install),
  });

  // Daftarkan ke Wings lalu tarik config. Gagal di sini = server tetap ada di
  // panel (bisa di-retry), jangan hapus barisnya.
  try {
    await wingsCreateServer(nodeId, uuid, Boolean(body.start));
    await wingsSyncServer(nodeId, uuid).catch(() => undefined);
    audit("wings.server.create", uuid, "ok", { name: body.name, egg: egg.name });
    return NextResponse.json({ uuid }, { status: 201 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    audit("wings.server.create", uuid, "gagal", { error: msg });
    return NextResponse.json({ uuid, error: `terdaftar di panel, gagal di Wings: ${msg}` }, { status: 502 });
  }
}

export async function PATCH(req: NextRequest) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { uuid?: string; action?: WingsPowerAction };
  if (!body.uuid || !body.action) return NextResponse.json({ error: "uuid dan action wajib" }, { status: 400 });
  const srv = dbFindWingsServer(body.uuid);
  if (!srv) return NextResponse.json({ error: "server tidak ada" }, { status: 404 });
  // Power adalah operasi harian: klien boleh untuk servernya sendiri,
  // operator grant juga; viewer (baca saja) tidak.
  if (!canWrite(me, srv)) return NextResponse.json({ error: "bukan server Anda" }, { status: 403 });
  if ((body.action === "start" || body.action === "restart") && isSuspended(body.uuid)) {
    return NextResponse.json({ error: "masa aktif habis — perpanjang langganan di Billing" }, { status: 402 });
  }

  try {
    await wingsPower(srv.node_id, body.uuid, body.action);
    audit(`wings.server.${body.action}`, body.uuid, "ok");
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    audit(`wings.server.${body.action}`, body.uuid, "gagal", { error: msg });
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return NextResponse.json({ error: "hanya owner" }, { status: 403 });
  const uuid = new URL(req.url).searchParams.get("uuid");
  if (!uuid) return NextResponse.json({ error: "uuid wajib" }, { status: 400 });

  // Hapus di Wings dulu (container + volume). Kalau Wings gagal, baris panel
  // tetap disimpan supaya tidak ada container yatim tanpa jejak.
  const del = dbFindWingsServer(uuid);
  const delNode = del?.node_id ?? null;
  try {
    await wingsDeleteServer(delNode, uuid).catch(() => undefined);
  } catch {
    /* Wings mungkin sudah tidak punya server ini */
  }
  const ok = dbDeleteWingsServer(uuid);
  audit("wings.server.delete", uuid, ok ? "ok" : "tidak ada");
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "tidak ada" }, { status: 404 });
}
