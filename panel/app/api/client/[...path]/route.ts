// API klien ala Pterodactyl: kendalikan satu server dari luar panel dengan
// `Authorization: Bearer <api key>` (kunci dibuat di tab API server).
//
//   GET  /api/client/servers                       → server yang boleh diakses kunci ini
//   GET  /api/client/servers/{uuid}                → ringkasan server + status provisioning
//   GET  /api/client/servers/{uuid}/resources      → state live (CPU, RAM, disk, uptime)
//   POST /api/client/servers/{uuid}/power          → {"action":"start|stop|restart|kill"}   (scope control)
//   POST /api/client/servers/{uuid}/command        → {"command":"say hi"} atau {"commands":[…]} (scope console)

import { NextResponse, type NextRequest } from "next/server";
import { audit, dbUserById } from "@/lib/db";
import { canAccess } from "@/lib/access";
import { isSuspended } from "@/lib/billing";
import { dbFindWingsServer, dbListWingsServers } from "@/lib/wings-db";
import { wingsPower, wingsSendCommand, wingsServerState, type WingsPowerAction } from "@/lib/wings-client";
import { authenticateApiKey } from "@/lib/apikeys";
import { provisionSnapshot } from "@/lib/provision";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const ACTIONS: WingsPowerAction[] = ["start", "stop", "restart", "kill"];

export async function GET(req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) {
  const auth = authenticateApiKey(req.headers.get("authorization"), req.headers.get("x-api-key"));
  if (!auth.ok) return err(auth.error, auth.status);
  const user = dbUserById(auth.key.user_id);
  if (!user) return err("pemilik kunci tidak ada", 401);
  const me = { uid: user.id, username: user.username, name: user.name, role: user.role };
  const path = (await ctx.params).path ?? [];

  if (path.length === 1 && path[0] === "servers") {
    const rows = dbListWingsServers()
      .filter((s) => canAccess(me, s) && (!auth.key.server_uuid || s.uuid === auth.key.server_uuid))
      .map((s) => ({ uuid: s.uuid, name: s.name, provision_status: s.provision_status, geyser: s.geyser }));
    return NextResponse.json({ data: rows });
  }
  if (path.length === 2 && path[0] === "servers") {
    const srv = dbFindWingsServer(path[1]);
    if (!srv) return err("server tidak ada", 404);
    if (!canAccess(me, srv) || (auth.key.server_uuid && auth.key.server_uuid !== srv.uuid)) return err("kunci ini bukan untuk server tersebut", 403);
    if (!auth.scopes.includes("read")) return err("kunci tidak punya scope read", 403);
    const state = await wingsServerState(srv.node_id, srv.uuid).catch(() => null);
    return NextResponse.json({
      data: {
        uuid: srv.uuid,
        name: srv.name,
        state: state?.state ?? null,
        suspended: srv.suspended,
        provision: provisionSnapshot(srv.uuid),
        allocation: { ip: srv.allocation_ip, port: srv.allocation_port, public_port: srv.public_port },
      },
    });
  }
  if (path.length === 3 && path[0] === "servers" && path[2] === "resources") {
    const srv = dbFindWingsServer(path[1]);
    if (!srv) return err("server tidak ada", 404);
    if (!canAccess(me, srv) || (auth.key.server_uuid && auth.key.server_uuid !== srv.uuid)) return err("kunci ini bukan untuk server tersebut", 403);
    if (!auth.scopes.includes("read")) return err("kunci tidak punya scope read", 403);
    const state = await wingsServerState(srv.node_id, srv.uuid).catch(() => null);
    return NextResponse.json({ data: state });
  }
  return err("endpoint tidak ada", 404);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) {
  const auth = authenticateApiKey(req.headers.get("authorization"), req.headers.get("x-api-key"));
  if (!auth.ok) return err(auth.error, auth.status);
  const user = dbUserById(auth.key.user_id);
  if (!user) return err("pemilik kunci tidak ada", 401);
  const me = { uid: user.id, username: user.username, name: user.name, role: user.role };
  const path = (await ctx.params).path ?? [];
  const body = (await req.json().catch(() => ({}))) as { action?: string; command?: string; commands?: string[] };

  if (path.length === 3 && path[0] === "servers" && path[2] === "power") {
    const srv = dbFindWingsServer(path[1]);
    if (!srv) return err("server tidak ada", 404);
    if (!canAccess(me, srv) || (auth.key.server_uuid && auth.key.server_uuid !== srv.uuid)) return err("kunci ini bukan untuk server tersebut", 403);
    if (!auth.scopes.includes("control")) return err("kunci tidak punya scope control", 403);
    const action = body.action as WingsPowerAction;
    if (!ACTIONS.includes(action)) return err("action harus start|stop|restart|kill");
    if ((action === "start" || action === "restart") && isSuspended(srv.uuid)) return err("masa aktif habis", 402);
    try {
      await wingsPower(srv.node_id, srv.uuid, action);
      audit(`api.server.${action}`, srv.uuid, "ok", { key: auth.key.prefix });
      return NextResponse.json({ ok: true });
    } catch (e) {
      return err((e as Error).message, 502);
    }
  }
  if (path.length === 3 && path[0] === "servers" && path[2] === "command") {
    const srv = dbFindWingsServer(path[1]);
    if (!srv) return err("server tidak ada", 404);
    if (!canAccess(me, srv) || (auth.key.server_uuid && auth.key.server_uuid !== srv.uuid)) return err("kunci ini bukan untuk server tersebut", 403);
    if (!auth.scopes.includes("console")) return err("kunci tidak punya scope console", 403);
    const cmds = [...(Array.isArray(body.commands) ? body.commands : []), ...(body.command ? [body.command] : [])]
      .map((c) => String(c).replace(/[\r\n]+/g, " ").trim())
      .filter(Boolean)
      .slice(0, 10);
    if (!cmds.length) return err("command wajib");
    try {
      for (const c of cmds) await wingsSendCommand(srv.node_id, srv.uuid, c);
      audit("api.server.command", srv.uuid, "ok", { key: auth.key.prefix, commands: cmds });
      return NextResponse.json({ ok: true });
    } catch (e) {
      return err((e as Error).message, 502);
    }
  }
  return err("endpoint tidak ada", 404);
}
