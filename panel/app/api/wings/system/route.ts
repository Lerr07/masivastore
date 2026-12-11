// GET   /api/wings/system?node=N — info mesin + alokasi untuk satu node (owner saja).
// PATCH /api/wings/system          — atur domain dasar / host publik node.
// Token tidak pernah dikembalikan.
//
// `host`/`memory`/`disk` hanya akurat untuk mesin panel sendiri; node lain
// dilaporkan lewat Wings /api/system (field `wings`).

import { statfs } from "node:fs/promises";
import dns from "node:dns/promises";
import os from "node:os";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import {
  dbGetNode,
  dbListEggs,
  dbListNodePorts,
  dbListNodes,
  dbListWingsServers,
  dbLocalNode,
  getNodeConfig,
  getNodeDomain,
  getNodePublicHost,
  serverAddress,
  setNodeDomain,
  setNodePublicHost,
} from "@/lib/wings-db";
import { wingsSystemInfo } from "@/lib/wings-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
// Host publik boleh IP mentah (VPS NAT) atau nama domain.
const HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return NextResponse.json({ error: "hanya owner" }, { status: 403 });

  const nodeId = Number(new URL(req.url).searchParams.get("node")) || null;
  const node = (nodeId ? dbGetNode(nodeId) : null) ?? dbLocalNode();
  if (!node) return NextResponse.json({ error: "belum ada node" }, { status: 409 });
  const cfg = getNodeConfig();
  const isLocal = node.id === (dbLocalNode()?.id ?? 1);

  let wings: unknown = null;
  let wingsError: string | null = null;
  if (node.token) {
    try {
      wings = await wingsSystemInfo(node.id);
    } catch (e) {
      wingsError = (e as Error).message;
    }
  }

  let disk: { total: number; free: number } | null = null;
  try {
    const s = await statfs("/var/lib/pterodactyl/volumes");
    disk = { total: Number(s.blocks) * s.bsize, free: Number(s.bfree) * s.bsize };
  } catch {
    disk = null;
  }

  const nodeDomain = getNodeDomain(node.id);
  const publicHost = getNodePublicHost(node.id);
  // Cek DNS domain dasar sekali: pemain hanya bisa masuk kalau A record-nya
  // menunjuk ke mesin ini. Kegagalan resolve bukan error halaman.
  let dnsCheck: { domain: string; addresses: string[]; error: string | null } | null = null;
  if (nodeDomain) {
    try {
      dnsCheck = { domain: nodeDomain, addresses: await dns.resolve4(nodeDomain), error: null };
    } catch (e) {
      dnsCheck = { domain: nodeDomain, addresses: [], error: (e as Error).message };
    }
  }

  const servers = dbListWingsServers().filter((s) => (s.node_id ?? dbLocalNode()?.id ?? 1) === node.id);
  return NextResponse.json({
    node: {
      id: node.id,
      name: node.name,
      fqdn: node.fqdn,
      scheme: node.scheme,
      daemon_port: node.daemon_port,
      sftp_port: node.sftp_port,
      behind_proxy: node.behind_proxy === 1,
      memory_mb: node.memory_mb,
      disk_mb: node.disk_mb,
      ssh_port: node.ssh_port ?? null,
    },
    // Kapasitas vs terpakai: node menyimpan RAM/disk mesin, server menyimpan
    // jatahnya. Sum jatah = terpakai, sisanya masih bisa dijual.
    usage: {
      memory_mb: servers.reduce((n, s) => n + (s.memory_mb ?? 0), 0),
      disk_mb: servers.reduce((n, s) => n + (s.disk_mb ?? 0), 0),
      servers: servers.length,
      suspended: servers.filter((s) => s.suspended).length,
    },
    nodes: dbListNodes().map((n) => ({ id: n.id, name: n.name, fqdn: n.fqdn })),
    is_local: isLocal,
    configured: Boolean(cfg) && Boolean(node.token),
    node_uuid: node.uuid,
    token_id_masked: node.token_id ? mask(node.token_id) : null,
    domain: nodeDomain,
    public_host: publicHost,
    dns: dnsCheck,
    wings,
    wings_error: wingsError,
    host: {
      hostname: isLocal ? os.hostname() : node.fqdn,
      platform: isLocal ? os.platform() : "—",
      arch: isLocal ? os.arch() : "—",
      cpu_count: isLocal ? os.cpus().length : 0,
      uptime_s: isLocal ? Math.floor(os.uptime()) : 0,
    },
    memory: isLocal ? { total: os.totalmem(), free: os.freemem() } : { total: 0, free: 0 },
    disk: isLocal ? disk : null,
    counts: { servers: servers.length, eggs: dbListEggs().length },
    // Kolam port node: tiap baris = satu alokasi (port internal + padanan NAT).
    ports: dbListNodePorts(node.id),
    allocations: servers.map((s) => {
      const a = serverAddress(s, { nodeDomain, publicHost });
      return {
        uuid: s.uuid,
        name: s.name,
        ip: s.allocation_ip,
        port: a.internalPort,
        public_port: s.public_port ?? null,
        extra_ports: s.extra_ports,
        label: s.domain ?? null,
        hostname: a.hostname,
        connect: a.hostname ? `${a.hostname}:${a.port}` : `${publicHost || s.allocation_ip}:${a.port}`,
        srv: srvRecord(a.hostname, a.port, nodeDomain),
      };
    }),
  });
}

export async function PATCH(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return NextResponse.json({ error: "hanya owner" }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as { node?: number; domain?: string; public_host?: string };
  const node = (body.node ? dbGetNode(Number(body.node)) : null) ?? dbLocalNode();
  if (!node) return NextResponse.json({ error: "belum ada node" }, { status: 409 });

  // Dua isian node: domain dasar (dipakai semua server di node itu) dan host/IP
  // publik yang diketik pemain. Keduanya opsional — kirim hanya yang berubah.
  if (body.public_host !== undefined) {
    const host = String(body.public_host ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
    if (host && !HOST_RE.test(host)) {
      return NextResponse.json({ error: "host publik tidak valid — contoh: 173.212.202.60 atau play.masivastore.my.id" }, { status: 400 });
    }
    setNodePublicHost(host, node.id);
    audit("wings.node.publichost", "node", "ok", { host, node: node.id });
  }
  if (body.domain === undefined) {
    return NextResponse.json({ ok: true, public_host: getNodePublicHost(node.id) });
  }
  const domain = String(body.domain ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
  if (domain && !DOMAIN_RE.test(domain)) {
    return NextResponse.json({ error: "domain tidak valid — contoh: play.masivastore.my.id" }, { status: 400 });
  }
  setNodeDomain(domain, node.id);
  audit("wings.node.domain", "node", "ok", { domain, node: node.id });
  return NextResponse.json({ ok: true, domain, public_host: getNodePublicHost(node.id) });
}

/** Record SRV yang harus dipasang di DNS supaya pemain tidak perlu menulis port. */
function srvRecord(hostname: string | null, port: number, target: string): string | null {
  if (!hostname) return null;
  return `_minecraft._tcp.${hostname}. 3600 IN SRV 0 5 ${port} ${target || hostname}`;
}

function mask(v: string): string {
  return v.length <= 8 ? "***" : `${v.slice(0, 4)}…${v.slice(-4)}`;
}
