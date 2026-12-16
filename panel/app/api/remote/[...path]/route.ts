// Panel-side dari kontrak Wings (Pterodactyl "remote API").
//
// Wings memanggil SEBELAS endpoint ini dengan header
//   Authorization: Bearer <token_id>.<token>
// dan panel membalas JSON mentah (tanpa envelope {data} ala client API).
// Daftar persisnya kubaca dari source Wings: remote/servers.go.
//
//   GET  /api/remote/servers                 → {data:[...], meta:{...}}
//   GET  /api/remote/servers/{uuid}          → {settings, process_configuration}
//   GET  /api/remote/servers/{uuid}/install  → {container_image, entrypoint, script}
//   POST /api/remote/servers/{uuid}/install  → {successful, reinstall}
//   POST /api/remote/servers/{uuid}/archive  → {successful}
//   POST /api/remote/servers/{uuid}/transfer/{state}
//   POST /api/remote/servers/reset
//   POST /api/remote/activity                → {data:[...]}
//   POST /api/remote/sftp/auth
//   GET  /api/remote/backups/{uuid}?size=
//   POST /api/remote/backups/{uuid}
//   POST /api/remote/backups/{uuid}/restore  → {successful}

import { NextResponse, type NextRequest } from "next/server";
import { audit, getDb } from "@/lib/db";
import {
  dbFindWingsServer,
  dbListWingsServers,
  dbLocalNode,
  dbNodeByToken,
  dbSetInstallStatus,
  ensureWingsSchema,
  type NodeRow,
} from "@/lib/wings-db";
import { buildInstallScript, buildProcessConfiguration, buildSettings, type WingsServer } from "@/lib/wings";
import { authenticateSftp } from "@/lib/sftp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Node pemanggil: cocokkan header `<token_id>.<token>` ke tiap node terdaftar.
 * Tiap Wings hanya boleh melihat server yang ditugaskan ke node-nya sendiri.
 */
function node(req: NextRequest): NodeRow | null {
  return dbNodeByToken(req.headers.get("authorization"));
}

/** Server hanya boleh disentuh kalau memang milik node pemanggil. */
function ownNode(srv: WingsServer | null, n: NodeRow): WingsServer | null {
  if (!srv) return null;
  return (srv.node_id ?? dbLocalNode()?.id ?? 1) === n.id ? srv : null;
}

function serverJson(srv: WingsServer) {
  return {
    uuid: srv.uuid,
    settings: buildSettings(srv),
    process_configuration: buildProcessConfiguration(srv),
  };
}

const notFound = () => NextResponse.json({ errors: [{ code: "NotFound", status: "404", detail: "Server tidak ditemukan." }] }, { status: 404 });
const forbidden = () => NextResponse.json({ errors: [{ code: "Forbidden", status: "403", detail: "Node tidak terotorisasi untuk panel ini." }] }, { status: 403 });

export async function GET(req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) {
  ensureWingsSchema();
  const n = node(req);
  if (!n) return forbidden();
  const path = (await ctx.params).path ?? [];
  const url = new URL(req.url);
  const page = Math.max(0, Number(url.searchParams.get("page") ?? 0));
  const perPage = Math.min(200, Math.max(1, Number(url.searchParams.get("per_page") ?? 50)));

  // GET /servers — daftar server di node ini saja.
  if (path.length === 1 && path[0] === "servers") {
    const all = dbListWingsServers().filter((s) => (s.node_id ?? dbLocalNode()?.id ?? 1) === n.id);
    const from = page * perPage;
    const slice = all.slice(from, from + perPage);
    return NextResponse.json({
      data: slice.map(serverJson),
      meta: {
        current_page: page + 1,
        from: slice.length ? from + 1 : 0,
        last_page: Math.max(1, Math.ceil(all.length / perPage)),
        per_page: perPage,
        to: from + slice.length,
        total: all.length,
      },
    });
  }

  // GET /servers/{uuid}
  if (path.length === 2 && path[0] === "servers") {
    const srv = ownNode(dbFindWingsServer(path[1]), n);
    return srv ? NextResponse.json(serverJson(srv)) : notFound();
  }

  // GET /servers/{uuid}/install
  if (path.length === 3 && path[0] === "servers" && path[2] === "install") {
    const srv = ownNode(dbFindWingsServer(path[1]), n);
    return srv ? NextResponse.json(buildInstallScript(srv)) : notFound();
  }

  // GET /backups/{uuid}?size= — Wings minta URL upload bertanda tangan.
  // Backup S3 tidak dikonfigurasi (1 node, RAM kecil): balas 422 supaya Wings
  // menandai backup lokal saja. ponytail: tambah S3 kalau multi-node.
  if (path.length === 2 && path[0] === "backups") {
    return NextResponse.json(
      { errors: [{ code: "BackupNotSupported", status: "422", detail: "Backup remote (S3) tidak dikonfigurasi di node ini." }] },
      { status: 422 },
    );
  }

  return notFound();
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ path?: string[] }> }) {
  ensureWingsSchema();
  const n = node(req);
  if (!n) return forbidden();
  const path = (await ctx.params).path ?? [];
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  // POST /servers/reset — Wings selesai boot, bersihkan status macet.
  if (path.length === 2 && path[0] === "servers" && path[1] === "reset") {
    getDb().exec(
      `UPDATE wings_servers SET install_status = NULL WHERE install_status IN ('install_failed','reinstall_failed') AND COALESCE(node_id,1) = ${n.id}`,
    );
    return new NextResponse(null, { status: 204 });
  }

  // POST /servers/{uuid}/install — hasil install dari Wings.
  if (path.length === 3 && path[0] === "servers" && path[2] === "install") {
    const uuid = path[1];
    if (!ownNode(dbFindWingsServer(uuid), n)) return notFound();
    dbSetInstallStatus(uuid, Boolean(body.successful), Boolean(body.reinstall));
    audit(body.successful ? "wings.install.ok" : "wings.install.failed", uuid, body.successful ? "ok" : "gagal", body);
    return new NextResponse(null, { status: 204 });
  }

  // POST /servers/{uuid}/archive — Wings selesai membuat arsip backup.
  if (path.length === 3 && path[0] === "servers" && path[2] === "archive") {
    return ownNode(dbFindWingsServer(path[1]), n) ? new NextResponse(null, { status: 204 }) : notFound();
  }

  // POST /servers/{uuid}/transfer/{state}
  if (path.length === 4 && path[0] === "servers" && path[2] === "transfer") {
    if (!ownNode(dbFindWingsServer(path[1]), n)) return notFound();
    audit("wings.transfer", path[1], path[3], body);
    return new NextResponse(null, { status: 204 });
  }

  // POST /activity — Wings mengirim log aktivitas (best-effort).
  if (path.length === 1 && path[0] === "activity") {
    const items = Array.isArray(body.data) ? body.data : [];
    for (const it of items.slice(0, 100)) {
      const row = it as Record<string, unknown>;
      audit("wings.activity", typeof row.server === "string" ? row.server : null, String(row.action ?? "activity"), row);
    }
    return new NextResponse(null, { status: 204 });
  }

  // POST /sftp/auth — Wings memvalidasi kredensial SFTP ke panel.
  // Username `<user>.<uuid8>`; password = password akun panel (lihat lib/sftp.ts).
  if (path.length === 2 && path[0] === "sftp" && path[1] === "auth") {
    const username = String(body.username ?? "");
    const password = String(body.password ?? "");
    const auth = authenticateSftp(username, password);
    if (!auth.ok) {
      // Wings menerjemahkan 4xx di sini jadi "kredensial salah" di klien SFTP.
      audit("wings.sftp.auth", null, "gagal", { username, ip: body.ip, detail: auth.detail });
      return NextResponse.json(
        { errors: [{ code: "AuthenticationFailed", status: "401", detail: auth.detail }] },
        { status: 401 },
      );
    }
    return NextResponse.json({ server: auth.server, user: auth.user, permissions: auth.permissions });
  }

  // POST /backups/{uuid} — Wings melaporkan status backup lokal.
  if (path.length === 2 && path[0] === "backups") {
    audit("wings.backup.status", path[1], body.successful ? "ok" : "gagal", body);
    return new NextResponse(null, { status: 204 });
  }

  // POST /backups/{uuid}/restore
  if (path.length === 3 && path[0] === "backups" && path[2] === "restore") {
    audit("wings.backup.restore", path[1], body.successful ? "ok" : "gagal", body);
    return new NextResponse(null, { status: 204 });
  }

  return notFound();
}

// Wings selalu mengirim request kecil; respons harus cepat. Tetap JSON.
export const fetchCache = "force-no-store";
