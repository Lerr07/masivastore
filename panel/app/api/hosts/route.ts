// GET /api/hosts — daftar NODE: satu mesin + base agent :8090 + server yang
// berjalan di sana. Token dibuang seperti /api/servers.

import { NextResponse } from "next/server";
import { authEnabled, requireUser } from "@/lib/auth";
import { callAgent } from "@/lib/agent";
import { audit, dbAllocPortPair, dbDeleteHost, dbSetHostPorts } from "@/lib/db";
import { listHosts, listServers } from "@/lib/registry";
import type { AgentStatus, NodeCapacity, NodeView } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROBE_MS = 6_000;

export async function GET() {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (authEnabled() && me.role !== "owner") {
    return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });
  }

  const [hosts, servers] = await Promise.all([listHosts(), listServers()]);

  // Status server diambil sekali (sudah di-query paralel oleh GET /api/servers),
  // dikelompokkan per host supaya node tidak mem-probe ulang tiap agent server.
  const serverStatuses = new Map<string, Array<{ id: string; name: string; status: AgentStatus | null }>>();
  await Promise.all(
    servers.map(async (s) => {
      try {
        const status = await callAgent<AgentStatus>(s, "/status", { timeoutMs: PROBE_MS });
        const list = serverStatuses.get(s.host) ?? [];
        list.push({ id: s.id, name: s.name, status });
        serverStatuses.set(s.host, list);
      } catch {
        const list = serverStatuses.get(s.host) ?? [];
        list.push({ id: s.id, name: s.name, status: null });
        serverStatuses.set(s.host, list);
      }
    }),
  );

  const nodes: NodeView[] = await Promise.all(
    hosts.map(async (h) => {
      let agentUp = false;
      let capacity: NodeCapacity | undefined;
      let capacityError: string | undefined;

      // Dua panggilan berbeda, dua try berbeda: agent lama belum punya /node,
      // dan itu tidak boleh membuat node yang hidup dilaporkan mati.
      try {
        await callAgent(h, "/status", { timeoutMs: PROBE_MS });
        agentUp = true;
      } catch {
        agentUp = false;
      }

      if (agentUp) {
        try {
          const n = await callAgent<{
            cores: number; mem_mb: number; load1: number | null;
            disk_gb_total: number; disk_gb_used: number; disk_gb_free: number;
            alloc: { cpu_pct: number; mem_mb: number };
            free: { cpu_pct: number; mem_mb: number };
            services: NodeCapacity["services"];
          }>(h, "/node", { timeoutMs: PROBE_MS });
          capacity = {
            cores: n.cores,
            mem_mb: n.mem_mb,
            load1: n.load1,
            disk_gb_total: n.disk_gb_total,
            disk_gb_used: n.disk_gb_used,
            disk_gb_free: n.disk_gb_free,
            alloc_cpu_pct: n.alloc.cpu_pct,
            alloc_mem_mb: n.alloc.mem_mb,
            free_cpu_pct: n.free.cpu_pct,
            free_mem_mb: n.free.mem_mb,
            services: n.services,
          };
        } catch (e) {
          // Biasanya: agent versi lama (belum ada /node) → kapasitas tak diketahui.
          capacityError = (e as Error).message;
        }
      }

      return {
        host: h.host,
        agentUp,
        capacity,
        capacityError,
        domain: h.domain ?? "",
        ports: h.ports ?? [],
        port_pairs: h.port_pairs ?? [],
        servers: serverStatuses
          .get(h.host)
          ?.map((st) => ({
            id: st.id,
            name: st.name,
            port: st.status?.port ?? 25565,
            service: st.status?.service,
          })) ?? [],
      };
    }),
  );

  return NextResponse.json(
    { hosts: nodes },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** PATCH /api/hosts — setel domain dasar + daftar port node (dipakai wizard). */
export async function PATCH(req: Request) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (me.role !== "owner") return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as { host?: string; domain?: string; ports?: number[]; port_pairs?: Array<[number, number]> };
  const ip = String(body.host ?? "").trim();
  const domain = String(body.domain ?? "").trim().toLowerCase();
  const ports = Array.isArray(body.ports)
    ? [...new Set(body.ports.map(Number).filter((p) => Number.isInteger(p) && p >= 1 && p <= 65535))]
    : [];
  const portPairs = Array.isArray(body.port_pairs)
    ? body.port_pairs
        .map((p) => [Number(p[0]), Number(p[1])] as [number, number])
        .filter(([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b >= 1 && a <= 65535 && b <= 65535)
    : [];
  if (!ip) return NextResponse.json({ error: "host wajib" }, { status: 400 });
  if (domain && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain)) {
    return NextResponse.json({ error: "domain tidak valid" }, { status: 400 });
  }
  dbSetHostPorts(ip, domain, ports, portPairs);
  audit("host.ports", ip, "ok", { domain, ports, port_pairs: portPairs });
  return NextResponse.json({ ok: true, domain, ports, port_pairs: portPairs });
}

/** POST /api/hosts/alloc-port — port bebas berikutnya pada rentang node. */
export async function POST(req: Request) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (me.role !== "owner") return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });

  const body = (await req.json().catch(() => ({}))) as { host?: string };
  const ip = String(body.host ?? "").trim();
  const pair = dbAllocPortPair(ip);
  if (!pair) return NextResponse.json({ error: "port node penuh" }, { status: 409 });
  return NextResponse.json({ ok: true, ...pair });
}

// DELETE /api/hosts?host=<ip> — buang node dari registry.
// Ditolak kalau node masih punya server: hapus servernya dulu, supaya tidak
// ada baris server yang menunjuk ke host yang sudah tidak ada.
export async function DELETE(req: Request) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (me.role !== "owner") return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });

  const ip = new URL(req.url).searchParams.get("host")?.trim();
  if (!ip) return NextResponse.json({ error: "butuh ?host=<ip>" }, { status: 400 });

  const used = (await listServers()).filter((s) => s.host === ip);
  if (used.length) {
    return NextResponse.json(
      { error: `node masih punya ${used.length} server — hapus servernya dulu` },
      { status: 409 },
    );
  }

  const ok = dbDeleteHost(ip);
  audit("host.remove", ip, ok ? "ok" : "tidak ada");
  return ok
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "node tidak ada" }, { status: 404 });
}