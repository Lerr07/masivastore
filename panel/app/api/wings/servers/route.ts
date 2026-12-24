// GET  /api/wings/servers        — daftar server Wings + state live
// POST /api/wings/servers        — buat server baru dari egg (ala Pterodactyl)
// PATCH/DELETE /api/wings/servers?uuid=... — power / hapus

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbGetEgg, dbGetNode, dbListNodes, dbUsedPublicPorts, serverAddress, dbInsertWingsServer, dbListWingsServers, dbFindWingsServer, dbDeleteWingsServer } from "@/lib/wings-db";
import { canAccess, canWrite, isOwner } from "@/lib/access";
import { loaderOf, softwareOf } from "@/lib/mcKind";
import { isSuspended } from "@/lib/billing";
import { startProvision } from "@/lib/provision";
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

// Batas tunggu per server saat membaca state. Polling 5 detik tidak boleh
// menghabiskan lebih dari satu interval untuk satu node yang bisu: dulu 5_000ms
// berarti setiap kunjungan menunggu lima detik penuh di skeleton, lalu statusnya
// tidak pernah diperbarui lagi. 1_400ms cukup untuk Wings di LAN, dan node yang
// lebih lambat dilaporkan "tak dilaporkan" — bukan memblokir seluruh daftar.
const STATE_TIMEOUT_MS = 1_400;

export async function GET() {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  // Klien hanya melihat servernya sendiri; admin melihat semua.
  const servers = dbListWingsServers().filter((s) => canAccess(me, s));
  const nodeNames = new Map(dbListNodes().map((n) => [n.id, n.name] as const));
  const rows = await Promise.all(
    servers.map(async (srv) => {
      let state: string | null = null;
      // Kenapa state kosong itu penting dibedakan: "wingTimeout" (Wings tidak
      // menjawab dalam batas waktu) dan "wingError" (Wings menolak / token salah)
      // butuh kalimat berbeda di daftar. Menyatukan keduanya jadi "tak diketahui"
      // membuat operator tidak bisa membedakan server mati dari panel yang buta.
      let stateProbe: "live" | "timeout" | "error" = "timeout";
      try {
        const s = await Promise.race([
          wingsServerState(srv.node_id, srv.uuid),
          new Promise<null>((r) => setTimeout(() => r(null), STATE_TIMEOUT_MS)),
        ]);
        if (s) {
          state = s.state;
          stateProbe = "live";
        }
      } catch {
        state = null;
        stateProbe = "error";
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
        state_probe: stateProbe,
        install_status: srv.status,
        provision_status: srv.provision_status,
        provision_error: srv.provision_error,
        geyser: srv.geyser,
        domain: srv.domain,
        hostname: serverAddress(srv).hostname,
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
    domain?: string | null;
    node_id?: number | null;
    env?: Record<string, string>;
    image?: string;
    start?: boolean;
    skip_install?: boolean;
    owner_id?: number | null;
    geyser?: boolean;
  };

  if (!body.egg_id || !body.name) return NextResponse.json({ error: "egg_id dan name wajib" }, { status: 400 });
  const egg = dbGetEgg(body.egg_id);
  if (!egg) return NextResponse.json({ error: "egg tidak ditemukan" }, { status: 404 });

  // Pilih image: yang diminta, atau yang pertama di egg.
  const images = Object.values(egg.json.docker_images ?? {});
  const image = body.image ?? images[0];
  if (!image) return NextResponse.json({ error: "egg tidak punya docker_images" }, { status: 400 });

  const memory = Math.max(256, Math.min(4096, body.memory_mb ?? 1024));

  // Server baru masuk ke node yang diminta; kosong = node lokal.
  const nodeId = body.node_id ? Number(body.node_id) : null;
  if (nodeId && !dbGetNode(nodeId)) return NextResponse.json({ error: "node tidak ada" }, { status: 404 });
  // Port dan subdomain tidak wajib: kosong = ambil dari rentang port node +
  // subdomain otomatis (lihat dbInsertWingsServer).
  const port = body.port ? Math.floor(body.port) : 0;
  if (port && (port < 1 || port > 65535)) return NextResponse.json({ error: "port harus 1–65535" }, { status: 400 });
  if (port) {
    const taken = dbListWingsServers().some(
      (s) => (s.node_id ?? 1) === (nodeId ?? 1) && (s.allocation_port === port || s.public_port === port),
    );
    if (taken) return NextResponse.json({ error: `port ${port} sudah dipakai server lain di node ini` }, { status: 400 });
  }

  if (body.public_port) {
    const pp = Math.floor(Number(body.public_port));
    if (!Number.isFinite(pp) || pp < 1 || pp > 65535) return NextResponse.json({ error: "port publik harus 1–65535" }, { status: 400 });
    if (dbUsedPublicPorts(undefined, nodeId).includes(pp)) return NextResponse.json({ error: `port publik ${pp} sudah dipakai server lain di node ini` }, { status: 400 });
  }

  // Bedrock/HP (Geyser) hanya untuk server Java yang bisa memuat plugin/mod.
  const geyser = Boolean(body.geyser) && loaderOf(`${egg.name} ${image}`) !== null && softwareOf(`${egg.name} ${image}`) !== "bedrock";

  let uuid: string;
  try {
    uuid = dbInsertWingsServer({
      egg_id: body.egg_id,
      name: body.name,
      image,
      memory_mb: memory,
      disk_mb: body.disk_mb ?? 0,
      cpu_percent: body.cpu_percent ?? 0,
      allocation_ip: body.ip ?? "0.0.0.0",
      allocation_port: port || undefined,
      node_id: nodeId,
      domain: typeof body.domain === "string" ? body.domain.trim().toLowerCase() || null : null,
      public_port: body.public_port ? Math.floor(body.public_port) : null,
      owner_id: body.owner_id ?? null,
      env: body.env ?? {},
      skip_install: Boolean(body.skip_install),
      geyser,
    });
  } catch (e) {
    // dbInsertWingsServer menghitung port/subdomain sendiri; rentang penuh
    // adalah kesalahan input admin, bukan 500.
    return NextResponse.json({ error: (e as Error).message }, { status: 409 });
  }

  // Daftarkan ke Wings lalu tarik config. Gagal di sini = server tetap ada di
  // panel (bisa di-retry), jangan hapus barisnya.
  try {
    await wingsCreateServer(nodeId, uuid, Boolean(body.start));
    await wingsSyncServer(nodeId, uuid).catch(() => undefined);
    audit("wings.server.create", uuid, "ok", { name: body.name, egg: egg.name, geyser });
    // Alur provisioning yang terlihat klien: installing → (installing-geyser) →
    // configuring → starting (pop-up EULA) → running.
    startProvision(uuid, { geyser });
    // Kembalikan alokasi hasil hitung node supaya UI bisa menampilkan langsung.
    const made = dbFindWingsServer(uuid);
    return NextResponse.json(
      { uuid, allocation_port: made?.allocation_port, public_port: made?.public_port, domain: made?.domain, node_id: made?.node_id, geyser },
      { status: 201 },
    );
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
