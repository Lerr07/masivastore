// GET  /api/servers — registry + status tiap agent, paralel.
// POST /api/servers — daftarkan agent yang sudah ada (url + token), verifikasi dulu.
//
// Padanan manager.py, tapi: token tidak pernah keluar ke browser, duplikat ditolak,
// dan setiap perubahan registry tercatat di tabel audit.

import { NextResponse } from "next/server";
import { callAgent } from "@/lib/agent";
import { audit, dbGetJob, dbInsertServer, dbUpsertHost } from "@/lib/db";
import { listServers, toPublic } from "@/lib/registry";
import { authEnabled, requireUser, visibleServers } from "@/lib/auth";
import type { AgentStatus, ServerRecord } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS_TIMEOUT_MS = 8_000;

export async function GET() {
  // Member hanya menerima server yang di-grant; penyaringan di server, bukan di UI.
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const visible = visibleServers(me);
  const servers = (await listServers()).filter((srv) => visible === "all" || visible.includes(srv.id));

  const rows = await Promise.all(
    servers.map(async (srv) => {
      const base = toPublic(srv);
      // Server baru lahir SEBELUM provisioning selesai (url/token masih kosong).
      // Jangan dipukuli ke agent — tunjukkan progres dari job-nya.
      if (!srv.url) {
        const job = srv.install_job ? dbGetJob(srv.install_job) : null;
        const installing =
          job && job.status === "running"
            ? { pct: job.pct, phase: job.phase ?? "menyiapkan…" }
            : { pct: job?.pct ?? 0, phase: job?.status === "failed" ? `gagal: ${job.error ?? "provisioning gagal"}` : "menyiapkan…" };
        return { ...base, status: null, installing };
      }
      try {
        const status = await callAgent<AgentStatus>(srv, "/status", { timeoutMs: STATUS_TIMEOUT_MS });
        return { ...base, status };
      } catch (e) {
        return { ...base, status: null, error: (e as Error).message };
      }
    }),
  );

  return NextResponse.json({ servers: rows }, { headers: { "Cache-Control": "no-store" } });
}

type Body = { name?: string; url?: string; token?: string; tags?: string[]; host?: string };

export async function POST(req: Request) {
  // Mendaftarkan agent = menyimpan token host: khusus pemilik panel.
  const owner = await requireUser();
  if (!owner) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (authEnabled() && owner.role !== "owner") return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const url = String(body.url ?? "")
    .trim()
    .replace(/\/+$/, "");
  if (!/^https?:\/\//.test(url)) {
    return NextResponse.json({ error: "url harus http://host:port" }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return NextResponse.json({ error: "url tidak valid" }, { status: 400 });
  }

  /* host = mesin pemilik agent, WAJIB IP/hostname dari URL. Jangan pakai
     body.host: agent melaporkan socket.gethostname() (mis. vps-drbupv-18182)
     yang hanya resolve di mesinnya sendiri, dan panel jadi menulis baris hosts
     hantu yang tak bisa dihubungi. */
  const host = parsed.hostname;
  const candidate: ServerRecord = {
    id: `s${Date.now()}`,
    name: String(body.name ?? "").trim() || url,
    url,
    host,
    token: String(body.token ?? ""),
    tags: Array.isArray(body.tags) ? body.tags.filter((t) => typeof t === "string") : [],
  };

  // Verifikasi sebelum menyimpan: agent harus menjawab /status dengan token ini.
  let status: AgentStatus;
  try {
    status = await callAgent<AgentStatus>(candidate, "/status", { timeoutMs: 10_000 });
  } catch (e) {
    audit("server.add", candidate.url, "failed", { error: (e as Error).message });
    return NextResponse.json({ error: `agent tidak menjawab: ${(e as Error).message}` }, { status: 502 });
  }

  const duplicate = (await listServers()).find((s) => s.url === candidate.url);
  if (duplicate) {
    return NextResponse.json(
      { error: `agent di ${candidate.url} sudah terdaftar sebagai ${duplicate.name}` },
      { status: 409 },
    );
  }

  dbInsertServer(candidate);

  // hosts menunjuk base agent node (:8090) bila URL yang didaftarkan adalah agent
  // server (port > 8090); agent server tetap hidup sebagai baris servers.
  const baseUrl = Number(parsed.port || "80") > 8090 ? `http://${parsed.hostname}:8090` : url;
  dbUpsertHost({ host, url: baseUrl, token: candidate.token });
  audit("server.add", candidate.name, "ok", { url, host });

  return NextResponse.json(
    { ok: true, server: { ...toPublic(candidate), status } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
