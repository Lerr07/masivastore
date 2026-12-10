// GET    /api/wings/nodes            — daftar node (token tidak pernah dikirim utuh)
// GET    /api/wings/nodes?op=test&id= — uji koneksi ke Wings node itu
// GET    /api/wings/nodes?op=config&id= — config.yml siap tempel di mesin node
// POST   /api/wings/nodes            — daftar node baru (uuid + token dibuat di sini)
// PATCH  /api/wings/nodes            — ubah node (fqdn, port, domain, host publik, token)
// DELETE /api/wings/nodes?id=        — hapus node (harus kosong dari server)
//
// Satu baris `nodes` = satu mesin yang menjalankan Wings. Panel memanggil
// Wings tiap node lewat `scheme://fqdn:daemon_port`; Wings memanggil balik
// panel memakai pasangan token_id/token miliknya sendiri.

import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbDeleteNode, dbGetNode, dbInsertNode, dbListNodes, dbUpdateNode, type NodeRow } from "@/lib/wings-db";
import { wingsSystemInfo } from "@/lib/wings-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

const HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;
const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const NAME_RE = /^[A-Za-z0-9 ._-]{1,100}$/;

function mask(v: string): string {
  return v.length <= 8 ? "***" : `${v.slice(0, 4)}…${v.slice(-4)}`;
}

function nodeJson(n: NodeRow) {
  return {
    id: n.id,
    uuid: n.uuid,
    name: n.name,
    fqdn: n.fqdn,
    scheme: n.scheme,
    daemon_port: n.daemon_port,
    sftp_port: n.sftp_port,
    behind_proxy: n.behind_proxy === 1,
    domain: n.domain,
    public_host: n.public_host,
    memory_mb: n.memory_mb,
    disk_mb: n.disk_mb,
    port_start: n.port_start,
    port_end: n.port_end,
    token_id_masked: n.token_id ? mask(n.token_id) : null,
    configured: Boolean(n.token && n.token_id),
  };
}

/** config.yml Wings untuk node ini — `remote` menunjuk ke panel, bukan sebaliknya. */
function configYaml(n: NodeRow, panelUrl: string): string {
  return `debug: false
uuid: ${n.uuid}
token_id: ${n.token_id}
token: ${n.token}
api:
  host: 0.0.0.0
  port: ${n.daemon_port}
  ssl:
    enabled: ${n.scheme === "https" ? "true" : "false"}
    cert: /etc/letsencrypt/live/${n.fqdn}/fullchain.pem
    key: /etc/letsencrypt/live/${n.fqdn}/privkey.pem
  upload_limit: 100
system:
  root_directory: /var/lib/pterodactyl
  data: /var/lib/pterodactyl/volumes
  archive_directory: /var/lib/pterodactyl/archives
  backup_directory: /var/lib/pterodactyl/backups
  username: pterodactyl
  timezone: Etc/UTC
  sftp:
    bind_address: 0.0.0.0
    bind_port: ${n.sftp_port}
  user:
    uid: 1000
    gid: 1000
docker:
  network:
    interface: 172.18.0.1
    name: pterodactyl_nw
    ispn: false
    driver: bridge
    interfaces:
      v4:
        subnet: 172.18.0.0/16
        gateway: 172.18.0.1
remote: ${panelUrl}
remote_query:
  timeout: 30
  boot_servers_per_page: 50
allowed_mounts: []
allowed_origins: []
`;
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const url = new URL(req.url);
  const op = url.searchParams.get("op");
  const id = Number(url.searchParams.get("id"));

  if (op === "test") {
    const n = dbGetNode(id);
    if (!n) return err("node tidak ada", 404);
    try {
      return NextResponse.json({ ok: true, info: await wingsSystemInfo(n.id) });
    } catch (e) {
      return NextResponse.json({ ok: false, error: (e as Error).message });
    }
  }

  if (op === "config") {
    const n = dbGetNode(id);
    if (!n) return err("node tidak ada", 404);
    if (!n.token) return err("node belum punya token — simpan ulang node untuk membuatnya", 409);
    const panelUrl = process.env.PANEL_URL ?? process.env.WINGS_PUBLIC_URL?.replace(/\/wings$/, "") ?? "https://panel.masivastore.my.id";
    return new NextResponse(configYaml(n, panelUrl), {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  return NextResponse.json(dbListNodes().map(nodeJson));
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    fqdn?: string;
    scheme?: string;
    daemon_port?: number;
    sftp_port?: number;
    behind_proxy?: boolean;
    domain?: string;
    public_host?: string;
    memory_mb?: number;
    disk_mb?: number;
    port_start?: number;
    port_end?: number;
  };

  const name = String(body.name ?? "").trim();
  if (!NAME_RE.test(name)) return err("nama node tidak valid (huruf, angka, spasi, . _ -)");
  const fqdn = String(body.fqdn ?? "").trim().toLowerCase();
  if (!HOST_RE.test(fqdn)) return err("FQDN tidak valid — contoh: node2.masivastore.my.id atau 10.0.0.5");
  if (dbListNodes().some((n) => n.fqdn === fqdn && n.daemon_port === (body.daemon_port ?? 8080))) {
    return err("node dengan FQDN dan port itu sudah terdaftar");
  }
  const domain = checkDomain(body.domain);
  if (domain instanceof Error) return err(domain.message);
  const publicHost = checkHost(body.public_host);
  if (publicHost instanceof Error) return err(publicHost.message);
  const range = checkRange(body.port_start, body.port_end);
  if (range instanceof Error) return err(range.message);

  const id = dbInsertNode({
    uuid: randomUUID(),
    name,
    fqdn,
    scheme: body.scheme === "https" ? "https" : "http",
    daemon_port: clampPort(body.daemon_port, 8080),
    sftp_port: clampPort(body.sftp_port, 2022),
    behind_proxy: body.behind_proxy ? 1 : 0,
    domain,
    public_host: publicHost,
    memory_mb: Math.max(0, Math.floor(Number(body.memory_mb) || 0)),
    disk_mb: Math.max(0, Math.floor(Number(body.disk_mb) || 0)),
    port_start: range.start,
    port_end: range.end,
    // Token baru: Wings memakai pasangan ini untuk memanggil panel.
    token_id: randomBytes(24).toString("base64").slice(0, 32),
    token: randomBytes(48).toString("base64").slice(0, 64),
  });
  audit("wings.node.create", "node", "ok", { id, fqdn });
  return NextResponse.json({ ok: true, node: nodeJson(dbGetNode(id)!) }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const body = (await req.json().catch(() => ({}))) as {
    id?: number;
    name?: string;
    fqdn?: string;
    scheme?: string;
    daemon_port?: number;
    sftp_port?: number;
    behind_proxy?: boolean;
    domain?: string;
    public_host?: string;
    memory_mb?: number;
    disk_mb?: number;
    port_start?: number;
    port_end?: number;
    rotate_token?: boolean;
  };
  const id = Number(body.id);
  const n = dbGetNode(id);
  if (!n) return err("node tidak ada", 404);

  const patch: Parameters<typeof dbUpdateNode>[1] = {};
  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (!NAME_RE.test(name)) return err("nama node tidak valid");
    patch.name = name;
  }
  if (body.fqdn !== undefined) {
    const fqdn = String(body.fqdn).trim().toLowerCase();
    if (!HOST_RE.test(fqdn)) return err("FQDN tidak valid");
    patch.fqdn = fqdn;
  }
  if (body.scheme !== undefined) patch.scheme = body.scheme === "https" ? "https" : "http";
  if (body.daemon_port !== undefined) patch.daemon_port = clampPort(body.daemon_port, 8080);
  if (body.sftp_port !== undefined) patch.sftp_port = clampPort(body.sftp_port, 2022);
  if (body.behind_proxy !== undefined) patch.behind_proxy = body.behind_proxy ? 1 : 0;
  if (body.domain !== undefined) {
    const d = checkDomain(body.domain);
    if (d instanceof Error) return err(d.message);
    patch.domain = d;
  }
  if (body.public_host !== undefined) {
    const h = checkHost(body.public_host);
    if (h instanceof Error) return err(h.message);
    patch.public_host = h;
  }
  if (body.memory_mb !== undefined) patch.memory_mb = Math.max(0, Math.floor(Number(body.memory_mb) || 0));
  if (body.disk_mb !== undefined) patch.disk_mb = Math.max(0, Math.floor(Number(body.disk_mb) || 0));
  if (body.port_start !== undefined || body.port_end !== undefined) {
    const range = checkRange(body.port_start ?? n.port_start, body.port_end ?? n.port_end);
    if (range instanceof Error) return err(range.message);
    patch.port_start = range.start;
    patch.port_end = range.end;
  }
  if (body.rotate_token) {
    patch.token_id = randomBytes(24).toString("base64").slice(0, 32);
    patch.token = randomBytes(48).toString("base64").slice(0, 64);
  }
  if (Object.keys(patch).length === 0) return err("tidak ada yang diubah");

  dbUpdateNode(id, patch);
  audit("wings.node.update", "node", "ok", { id, ...patch, token: undefined });
  return NextResponse.json({ ok: true, node: nodeJson(dbGetNode(id)!) });
}

export async function DELETE(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const id = Number(new URL(req.url).searchParams.get("id"));
  const n = dbGetNode(id);
  if (!n) return err("node tidak ada", 404);
  if (dbListNodes().length === 1) return err("node terakhir tidak bisa dihapus");
  const r = dbDeleteNode(id);
  if (!r.ok) return err(r.reason ?? "gagal menghapus", 409);
  audit("wings.node.delete", "node", "ok", { id, fqdn: n.fqdn });
  return NextResponse.json({ ok: true });
}

function clampPort(v: unknown, dflt: number): number {
  const p = Math.floor(Number(v));
  return Number.isFinite(p) && p >= 1 && p <= 65535 ? p : dflt;
}

function checkHost(v: unknown): string | Error {
  const h = String(v ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
  if (h && !HOST_RE.test(h)) return new Error("host publik tidak valid — contoh: 173.212.202.60 atau play.masivastore.my.id");
  return h;
}
/** Rentang port alokasi node; 0/0 = pakai default 25600 ke atas tanpa batas. */
function checkRange(a: unknown, b: unknown): { start: number; end: number } | Error {
  const start = Math.floor(Number(a) || 0);
  const end = Math.floor(Number(b) || 0);
  for (const [k, v] of [["awal", start], ["akhir", end]] as const) {
    if (v && (v < 1 || v > 65535)) return new Error(`port ${k} harus 1–65535`);
  }
  if (start && end && end < start) return new Error("port akhir harus ≥ port awal");
  return { start, end };
}

function checkDomain(v: unknown): string | Error {
  const d = String(v ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
  if (d && !DOMAIN_RE.test(d)) return new Error("domain tidak valid — contoh: play.masivastore.my.id");
  return d;
}
