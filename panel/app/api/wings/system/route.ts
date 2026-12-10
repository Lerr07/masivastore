// GET   /api/wings/system — info node untuk halaman Node (owner saja).
// PATCH /api/wings/system — atur domain dasar node (dipakai semua server).
// Token tidak pernah dikembalikan.

import { statfs } from "node:fs/promises";
import dns from "node:dns/promises";
import os from "node:os";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/db";
import { dbListEggs, dbListWingsServers, getNodeConfig, getNodeDomain, getNodePublicHost, serverAddress, setNodeDomain, setNodePublicHost } from "@/lib/wings-db";
import { wingsSystemInfo } from "@/lib/wings-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
// Host publik boleh IP mentah (VPS NAT) atau nama domain.
const HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;

export async function GET() {
  const me = await requireUser();
  if (!me || me.role !== "owner") return NextResponse.json({ error: "hanya owner" }, { status: 403 });

  const cfg = getNodeConfig();
  let wings: unknown = null;
  let wingsError: string | null = null;
  if (cfg) {
    try {
      wings = await wingsSystemInfo();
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

  const nodeDomain = getNodeDomain();
  const publicHost = getNodePublicHost();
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

  const servers = dbListWingsServers();
  return NextResponse.json({
    configured: Boolean(cfg),
    node_uuid: cfg?.uuid ?? null,
    token_id_masked: cfg ? mask(cfg.tokenId) : null,
    domain: nodeDomain,
    public_host: publicHost,
    dns: dnsCheck,
    wings,
    wings_error: wingsError,
    host: {
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      cpu_count: os.cpus().length,
      uptime_s: Math.floor(os.uptime()),
    },
    memory: { total: os.totalmem(), free: os.freemem() },
    disk,
    counts: { servers: servers.length, eggs: dbListEggs().length },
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

  const body = (await req.json().catch(() => ({}))) as { domain?: string; public_host?: string };
  // Dua isian node: domain dasar (dipakai semua server) dan host/IP publik
  // yang diketik pemain. Keduanya opsional — kirim hanya yang berubah.
  if (body.public_host !== undefined) {
    const host = String(body.public_host ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
    if (host && !HOST_RE.test(host)) {
      return NextResponse.json({ error: "host publik tidak valid — contoh: 173.212.202.60 atau play.masivastore.my.id" }, { status: 400 });
    }
    setNodePublicHost(host);
    audit("wings.node.publichost", "node", "ok", { host });
  }
  if (body.domain === undefined) {
    return NextResponse.json({ ok: true, public_host: getNodePublicHost() });
  }
  const domain = String(body.domain ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "");
  if (domain && !DOMAIN_RE.test(domain)) {
    return NextResponse.json({ error: "domain tidak valid — contoh: play.masivastore.my.id" }, { status: 400 });
  }
  setNodeDomain(domain);
  audit("wings.node.domain", "node", "ok", { domain });
  return NextResponse.json({ ok: true, domain, public_host: getNodePublicHost() });
}

/** Record SRV yang harus dipasang di DNS supaya pemain tidak perlu menulis port. */
function srvRecord(hostname: string | null, port: number, target: string): string | null {
  if (!hostname) return null;
  return `_minecraft._tcp.${hostname}. 3600 IN SRV 0 5 ${port} ${target || hostname}`;
}

function mask(v: string): string {
  return v.length <= 8 ? "***" : `${v.slice(0, 4)}…${v.slice(-4)}`;
}
