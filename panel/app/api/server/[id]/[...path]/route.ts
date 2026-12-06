// Proxy ke agent.py. Satu pintu, URL-nya sama dengan manager.py lama supaya
// klien tidak perlu tahu bedanya:
//   /api/server/<id>/status | metrics | mods | backups | versions | properties | files | resources
//   /api/server/<id>/prov/versions?software=… | prov/perfset?software=…&mc=…
//   /api/server/<id>/dl/file?path=…  | dl/backup?name=…   (streaming, tidak ditampung)

import { NextResponse } from "next/server";
import { AgentError, callAgent, streamFromAgent } from "@/lib/agent";
import { findServer } from "@/lib/registry";
import { canAccess, requireUser } from "@/lib/auth";
import type { ServerRecord } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; path: string[] }> };

const TIMEOUT_MS: Record<string, number> = {
  metrics: 8_000,
  status: 30_000,
  mods: 30_000,
  backups: 30_000,
  schedules: 30_000,
  // restore menghentikan layanan, snapshot, ekstrak, lalu start: bisa menit-an.
  restore: 620_000,
  versions: 30_000,
  properties: 30_000,
  files: 30_000,
  resources: 30_000,
  version: 600_000,
  action: 120_000,
};

const JSON_HEADERS = { "Cache-Control": "no-store" };

function fail(e: unknown) {
  if (e instanceof AgentError) return NextResponse.json({ error: e.message }, { status: e.status });
  const err = e as Error;
  return NextResponse.json({ error: `${err.name}: ${err.message}` }, { status: 500 });
}

async function target(id: string): Promise<ServerRecord> {
  const srv = await findServer(id);
  if (!srv) throw new AgentError("server tidak terdaftar", 404);
  return srv;
}

/** Teruskan body unduhan apa adanya; header yang relevan ikut, sisanya dibuang. */
function streamResponse(upstream: Response): Response {
  if (!upstream.ok || !upstream.body) {
    return NextResponse.json({ error: `agent menolak unduhan (HTTP ${upstream.status})` }, { status: 502 });
  }
  const headers = new Headers();
  for (const key of ["content-type", "content-length", "content-disposition"]) {
    const value = upstream.headers.get(key);
    if (value) headers.set(key, value);
  }
  headers.set("cache-control", "no-store");
  return new Response(upstream.body, { status: 200, headers });
}

export async function GET(req: Request, ctx: Ctx) {
  // Semua aksi server lewat pintu ini — di sini kepemilikan diperiksa, bukan di UI.
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });

  const { id, path } = await ctx.params;
  if (!canAccess(me, id, "view")) return NextResponse.json({ error: "tidak punya akses ke server ini" }, { status: 403 });
  // Resource (jatah RAM/CPU) hanya untuk pemilik panel — penyewa tak boleh membacanya.
  if (path[0] === "resources" && me.role !== "owner") {
    return NextResponse.json({ error: "jatah RAM/CPU hanya untuk pemilik panel" }, { status: 403 });
  }
  const url = new URL(req.url);

  try {
    const srv = await target(id);
    const [head, sub] = path;

    if (head === "dl") {
      if (sub === "file") {
        const rel = url.searchParams.get("path") ?? "";
        return streamResponse(await streamFromAgent(srv, `/files?download=${encodeURIComponent(rel)}`));
      }
      if (sub === "backup") {
        const name = url.searchParams.get("name") ?? "";
        return streamResponse(await streamFromAgent(srv, `/backups/download?name=${encodeURIComponent(name)}`));
      }
      return NextResponse.json({ error: "jenis unduhan tidak dikenal" }, { status: 400 });
    }

    if (head === "prov" && (sub === "versions" || sub === "perfset")) {
      const data = await callAgent(srv, `/provision/${sub}${url.search}`, { timeoutMs: 40_000 });
      return NextResponse.json(data, { headers: JSON_HEADERS });
    }

    if (!head) return NextResponse.json({ error: "endpoint tidak dikenal" }, { status: 404 });

    // Rekomendasi mod: agent butuh POST (op=popular), halaman memakai useFetch (GET).
    if (head === "mods" && sub === "popular") {
      const limit = Math.min(Number(url.searchParams.get("limit") ?? 8), 40);
      const offset = Math.max(Number(url.searchParams.get("offset") ?? 0), 0);
      const data = await callAgent(srv, "/mods", {
        body: { op: "popular", limit, offset },
        timeoutMs: 40_000,
      });
      return NextResponse.json(data, { headers: JSON_HEADERS });
    }
    // Ikon mod terpasang (batch lookup Modrinth) — dipakai daftar Terpasang.
    if (head === "mods" && sub === "icons") {
      const slugs = (url.searchParams.get("slugs") ?? "").split(",").filter(Boolean).slice(0, 40);
      const data = await callAgent(srv, "/mods", {
        body: { op: "icons", slugs },
        timeoutMs: 40_000,
      });
      return NextResponse.json(data, { headers: JSON_HEADERS });
    }

    const data = await callAgent(srv, `/${head}${url.search}`, {
      timeoutMs: TIMEOUT_MS[head] ?? 30_000,
    });
    return NextResponse.json(data, { headers: JSON_HEADERS });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  // Aksi mengubah keadaan (start/stop/restore/hapus berkas) butuh grant "operator".
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });

  const { id, path } = await ctx.params;
  if (!canAccess(me, id, "operate")) return NextResponse.json({ error: "tidak punya izin mengoperasikan server ini" }, { status: 403 });
  const head = path[0];
  if (head === "resources" && me.role !== "owner") {
    return NextResponse.json({ error: "jatah RAM/CPU hanya diubah pemilik panel" }, { status: 403 });
  }

  try {
    const srv = await target(id);
    const body = (await req.json().catch(() => ({}))) as unknown;

    if (!head) return NextResponse.json({ error: "endpoint tidak dikenal" }, { status: 404 });

    const data = await callAgent(srv, `/${head}`, {
      body,
      timeoutMs: TIMEOUT_MS[head] ?? 120_000,
    });
    return NextResponse.json(data, { headers: JSON_HEADERS });
  } catch (e) {
    return fail(e);
  }
}
