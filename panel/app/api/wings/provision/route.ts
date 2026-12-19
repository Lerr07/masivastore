// GET  /api/wings/provision?uuid=…        → status provisioning + job terakhir
// POST /api/wings/provision {uuid, action} → action: "eula" (setujui eula.txt) | "retry"

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { canAccess, canWrite } from "@/lib/access";
import { dbFindWingsServer } from "@/lib/wings-db";
import { approveEula, provisionSnapshot, startProvision } from "@/lib/provision";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const uuid = new URL(req.url).searchParams.get("uuid");
  if (!uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);
  return NextResponse.json({ ...provisionSnapshot(uuid), can_write: canWrite(me, srv) });
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as { uuid?: string; action?: string };
  if (!body.uuid) return err("uuid wajib");
  const srv = dbFindWingsServer(body.uuid);
  if (!srv) return err("server tidak ada", 404);
  if (!canAccess(me, srv)) return err("bukan server Anda", 403);
  if (!canWrite(me, srv)) return err("akses Anda hanya baca di server ini", 403);

  if (body.action === "eula") {
    if (srv.provision_status !== "starting") {
      return err(`server tidak sedang menunggu EULA (status: ${srv.provision_status ?? "—"})`, 409);
    }
    const r = await approveEula(srv.uuid);
    return r.ok ? NextResponse.json({ ok: true, status: "starting" }) : err(r.error, 500);
  }
  if (body.action === "retry") {
    if (srv.provision_status && srv.provision_status !== "failed") {
      return err(`provisioning masih berstatus ${srv.provision_status}`, 409);
    }
    const r = startProvision(srv.uuid, { geyser: srv.geyser });
    return NextResponse.json({ ok: true, ...r }, { status: 202 });
  }
  return err("action wajib: eula | retry");
}
