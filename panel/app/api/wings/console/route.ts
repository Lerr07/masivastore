// GET /api/wings/console?uuid=... — mint JWT + URL WebSocket console Wings.
//
// Browser connect langsung ke Wings (wss://node.../api/servers/{uuid}/ws),
// jadi origin panel tidak jadi perantara. JWT yang ditandatangani di sini
// hanya berlaku ~10 menit dan terikat ke satu server + satu user.

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { dbFindWingsServer, dbLocalNode } from "@/lib/wings-db";
import { canAccess } from "@/lib/access";
import { isSuspended } from "@/lib/billing";
import { signWingsJwt } from "@/lib/wings";
import { nodeOf } from "@/lib/wings-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });

  const uuid = new URL(req.url).searchParams.get("uuid");
  if (!uuid) return NextResponse.json({ error: "uuid wajib" }, { status: 400 });
  const srv = dbFindWingsServer(uuid);
  if (!srv) return NextResponse.json({ error: "server tidak ada" }, { status: 404 });
  if (!canAccess(me, srv)) return NextResponse.json({ error: "bukan server Anda" }, { status: 403 });
  if (isSuspended(uuid)) return NextResponse.json({ error: "masa aktif habis — perpanjang langganan di Billing" }, { status: 402 });

  const node = nodeOf(srv.node_id) ?? dbLocalNode();
  if (!node?.token) return NextResponse.json({ error: "node belum dikonfigurasi" }, { status: 503 });

  // Browser harus bisa menjangkau Wings mesin itu. Node lokal tetap lewat
  // reverse proxy panel (WINGS_PUBLIC_URL); node lain pakai URL daemonnya
  // sendiri — NAT butuh port publik Wings diteruskan ke daemon_port.
  // behind_proxy=1: Wings node ini tidak punya port publik sendiri (di balik
  // NAT / tunnel SSH), jadi browser masuk lewat nginx panel di /wings-node<id>/.
  const local = (dbLocalNode()?.id ?? 1) === node.id;
  const panelBase = process.env.PANEL_PUBLIC_URL ?? "https://panel.masivastore.my.id";
  const publicUrl = local
    ? process.env.WINGS_PUBLIC_URL ?? `${panelBase}/wings`
    : node.behind_proxy === 1
      ? `${panelBase}/wings-node${node.id}`
      // public_host = alamat join PEMAAIN (mis. play.masivastore.my.id), bukan
      // alamat daemon. Wings dicapai lewat fqdn node (node2.masivastore.my.id,
      // TLS di gateway rathole). Port dibuang kalau 443/80.
      : `${node.scheme}://${node.fqdn}${[80, 443].includes(node.daemon_port) ? "" : `:${node.daemon_port}`}`;
  const wsBase = publicUrl.replace(/^http/, "ws");
  const token = signWingsJwt(node.token, {
    serverUuid: uuid,
    userUuid: String(me.uid),
    // Klien boleh membuka konsol + mengirim perintah di servernya sendiri.
    permissions: me.role === "owner" ? ["*"] : ["websocket.connect", "control.console"],
    scope: "websocket",
    ttlSeconds: 600,
  });
  return NextResponse.json({ url: `${wsBase}/api/servers/${uuid}/ws`, token });
}
