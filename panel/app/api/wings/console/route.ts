// GET /api/wings/console?uuid=... — mint JWT + URL WebSocket console Wings.
//
// Browser connect langsung ke Wings (wss://node.../api/servers/{uuid}/ws),
// jadi origin panel tidak jadi perantara. JWT yang ditandatangani di sini
// hanya berlaku ~10 menit dan terikat ke satu server + satu user.

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { dbFindWingsServer, getNodeConfig } from "@/lib/wings-db";
import { canAccess } from "@/lib/access";
import { isSuspended } from "@/lib/billing";
import { signWingsJwt } from "@/lib/wings";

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

  const cfg = getNodeConfig();
  if (!cfg?.token) return NextResponse.json({ error: "node belum dikonfigurasi" }, { status: 503 });

  const publicUrl = process.env.WINGS_PUBLIC_URL ?? "https://panel.masivastore.my.id/wings";
  const wsBase = publicUrl.replace(/^http/, "ws");
  const token = signWingsJwt(cfg.token, {
    serverUuid: uuid,
    userUuid: String(me.uid),
    // Klien boleh membuka konsol + mengirim perintah di servernya sendiri.
    permissions: me.role === "owner" ? ["*"] : ["websocket.connect", "control.console"],
    scope: "websocket",
    ttlSeconds: 600,
  });
  return NextResponse.json({ url: `${wsBase}/api/servers/${uuid}/ws`, token });
}
