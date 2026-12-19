// GET    /api/wings/nodes            — daftar node (token tidak pernah dikirim utuh)
// GET    /api/wings/nodes?op=test&id= — uji koneksi ke Wings node itu
// GET    /api/wings/nodes?op=config&id= — config.yml siap tempel di mesin node
// Port alokasi node (satu port satu entri) lewat ?op=ports&id=… (GET/POST),
// ?op=ports&id=…&port_id=… (PATCH/DELETE).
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
import {
  dbAddNodePort,
  dbDeleteNode,
  dbDeleteNodePort,
  dbGetLocation,
  dbGetNode,
  dbInsertNode,
  dbListNodePorts,
  dbListNodes,
  dbUpdateNode,
  dbUpdateNodePort,
  type NodeRow,
} from "@/lib/wings-db";
import { wingsSystemInfo } from "@/lib/wings-client";
import { mountNodeVolume, syncNodeProxy } from "@/lib/node-sync";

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
    location_id: n.location_id ?? null,
    sftp_enabled: n.sftp_enabled !== 0,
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

  if (op === "ports") {
    const n = dbGetNode(id);
    if (!n) return err("node tidak ada", 404);
    return NextResponse.json(dbListNodePorts(n.id));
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
  const url = new URL(req.url);

  // Tambah satu alokasi port ke kolam node.
  if (url.searchParams.get("op") === "ports") {
    const node = dbGetNode(Number(url.searchParams.get("id")));
    if (!node) return err("node tidak ada", 404);
    const raw = (await req.json().catch(() => ({}))) as { port?: number; public_port?: number | null; note?: string | null };
    try {
      const row = dbAddNodePort(node.id, { port: raw.port, public_port: raw.public_port, note: raw.note });
      audit("wings.node.port.add", "node", "ok", { node: node.id, port: row.port, public: row.public_port });
      return NextResponse.json({ ok: true, port: row }, { status: 201 });
    } catch (e) {
      return err((e as Error).message);
    }
  }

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
    location_id?: number;
    sftp_enabled?: boolean;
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

  // Lokasi wajib: admin membuat lokasi dulu (Pterodactyl: Locations → Nodes).
  const locationId = Number(body.location_id);
  if (!Number.isInteger(locationId) || locationId <= 0) {
    return err("lokasi wajib dipilih — buat lokasi dulu di halaman Node");
  }
  if (!dbGetLocation(locationId)) return err("lokasi tidak ada", 404);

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
    location_id: locationId,
    sftp_enabled: body.sftp_enabled === false ? 0 : 1,
    // Token baru: Wings memakai pasangan ini untuk memanggil panel.
    token_id: randomBytes(24).toString("base64").slice(0, 32),
    token: randomBytes(48).toString("base64").slice(0, 64),
  });
  audit("wings.node.create", "node", "ok", { id, fqdn, location: locationId });
  return NextResponse.json({ ok: true, node: nodeJson(dbGetNode(id)!) }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const url = new URL(req.url);

  if (url.searchParams.get("op") === "ports") {
    const nodeId = Number(url.searchParams.get("id"));
    const portId = Number(url.searchParams.get("port_id"));
    const node = dbGetNode(nodeId);
    if (!node) return err("node tidak ada", 404);
    const rows = dbListNodePorts(node.id);
    const cur = rows.find((r) => r.id === portId);
    if (!cur) return err("alokasi tidak ada", 404);
    const body = (await req.json().catch(() => ({}))) as { public_port?: number | null; note?: string | null };
    if (body.public_port !== undefined) {
      // Port publik baru tak boleh kembar dengan alokasi lain di node ini.
      if (body.public_port) {
        const clash = rows.find((r) => r.id !== portId && r.public_port === Math.floor(Number(body.public_port)));
        if (clash) return err(`port publik ${body.public_port} sudah dipakai port ${clash.port}`);
      }
      if (body.public_port && (Number(body.public_port) < 1 || Number(body.public_port) > 65535)) {
        return err("port publik harus 1–65535");
      }
    }
    dbUpdateNodePort(portId, body);
    audit("wings.node.port.update", "node", "ok", { node: node.id, port: cur.port, ...body });
    return NextResponse.json({ ok: true });
  }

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
    ssh_port?: number | null;
    location_id?: number;
    sftp_enabled?: boolean;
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
  if (body.ssh_port !== undefined) {
    // Port SSH mesin node; 0/kosong = cabut (volume node tak bisa dibaca panel).
    const p = Math.floor(Number(body.ssh_port));
    patch.ssh_port = Number.isFinite(p) && p >= 1 && p <= 65535 ? p : null;
  }
  if (body.location_id !== undefined) {
    const lid = Number(body.location_id);
    if (!Number.isInteger(lid) || !dbGetLocation(lid)) return err("lokasi tidak ada", 404);
    patch.location_id = lid;
  }
  if (body.sftp_enabled !== undefined) patch.sftp_enabled = body.sftp_enabled ? 1 : 0;
  if (body.rotate_token) {
    patch.token_id = randomBytes(24).toString("base64").slice(0, 32);
    patch.token = randomBytes(48).toString("base64").slice(0, 64);
  }
  if (Object.keys(patch).length === 0) return err("tidak ada yang diubah");

  dbUpdateNode(id, patch);
  const sync = await syncNodeProxy();
  const mounted = await mountNodeVolume(id, dbGetNode(id)?.ssh_port ?? null);
  audit("wings.node.update", "node", "ok", { id, ...patch, token: undefined });
  return NextResponse.json({ ok: true, node: nodeJson(dbGetNode(id)!), sync, mount: mounted });
}

export async function DELETE(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const url = new URL(req.url);

  if (url.searchParams.get("op") === "ports") {
    const r = dbDeleteNodePort(Number(url.searchParams.get("port_id")));
    if (!r.ok) return err(r.reason ?? "gagal menghapus", 409);
    audit("wings.node.port.delete", "node", "ok", { port_id: url.searchParams.get("port_id") });
    return NextResponse.json({ ok: true });
  }

  const id = Number(url.searchParams.get("id"));
  const n = dbGetNode(id);
  if (!n) return err("node tidak ada", 404);
  if (dbListNodes().length === 1) return err("node terakhir tidak bisa dihapus");
  const r = dbDeleteNode(id);
  if (!r.ok) return err(r.reason ?? "gagal menghapus", 409);
  // Snippet nginx ikut dibersihkan supaya /wings-node<id>/ tidak menggantung.
  const sync = await syncNodeProxy();
  audit("wings.node.delete", "node", "ok", { id, fqdn: n.fqdn });
  return NextResponse.json({ ok: true, sync });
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
function checkDomain(v: unknown): string | Error {
  const d = String(v ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
  if (d && !DOMAIN_RE.test(d)) return new Error("domain tidak valid — contoh: play.masivastore.my.id");
  return d;
}
