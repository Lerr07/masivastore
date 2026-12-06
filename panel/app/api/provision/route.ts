// POST /api/provision — mulai job provisioning, balas segera dengan id job.
// Body: { host?: ip, target: <id server terdaftar>, payload: {...} }

import { NextResponse } from "next/server";
import { authEnabled, requireUser } from "@/lib/auth";
import { audit, dbAllocPortPair, dbCreateJob, dbReservePortPair, dbRunningJob } from "@/lib/db";
import { findHost, findServer } from "@/lib/registry";
import { startProvisionJob } from "@/lib/provision";
import type { ServerRecord } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Body = { host?: string; target?: string; payload?: Record<string, unknown> };

export async function POST(req: Request) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (authEnabled() && me.role !== "owner") {
    return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const running = dbRunningJob("provision");
  if (running) {
    return NextResponse.json(
      { error: `masih ada pembuatan server berjalan (job #${running.id})`, job: running },
      { status: 409 },
    );
  }

  const ip = String(body.host ?? "").trim();
  const payload = body.payload ?? {};
  if (!payload.name || !payload.software || !payload.mc_version) {
    return NextResponse.json({ error: "payload tidak lengkap: name, software, mc_version wajib" }, { status: 400 });
  }

  // Tujuan: agent di IP tertentu (hasil ensure), atau server terdaftar.
  let target: ServerRecord | null = null;
  if (ip) {
    const host = await findHost(ip);
    if (!host) {
      return NextResponse.json(
        { error: `agent di ${ip} belum terdaftar — jalankan "Pasang / verifikasi agent" dulu` },
        { status: 400 },
      );
    }
    target = { id: `host:${ip}`, name: ip, url: host.url, host: ip, token: host.token, domain: host.domain ?? "" };
    // Port: SELALU dari alokasi node. Wizard mengirim port default 25565 di
    // payload, dan dulu nilai itu dipakai apa adanya — server lahir di 25565
    // walau node mengalokasikan 22702→30064, jadi alamat publik yang dibuka
    // router tidak pernah cocok dengan server. Sekarang port yang diminta hanya
    // dipakai kalau memang ada di daftar alokasi node.
    const wantPort = Number(payload.port ?? 0);
    const pair = (wantPort ? dbReservePortPair(ip, wantPort) : null) ?? dbAllocPortPair(ip);
    if (!pair) {
      return NextResponse.json(
        { error: wantPort ? `port ${wantPort} tidak ada di alokasi node ${ip} dan tidak ada alokasi bebas` : `port node ${ip} penuh` },
        { status: 409 },
      );
    }
    payload.port = pair.port;
    payload.public_port = pair.public_port;
  } else {
    target = await findServer(String(body.target ?? ""));
    if (!target) return NextResponse.json({ error: "server target tidak terdaftar" }, { status: 404 });
  }

  const jobId = dbCreateJob("provision", ip || target.name, "menyiapkan…");
  audit("server.provision", String(payload.name), "started", { jobId, target: ip || target.name });

  // Sengaja tidak di-await: kerja berjalan di latar belakang proses Node.
  startProvisionJob(jobId, target, payload);

  return NextResponse.json({ ok: true, jobId }, { headers: { "Cache-Control": "no-store" } });
}
