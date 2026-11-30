// POST /api/hosts/ensure — pastikan ip:8090 punya agent yang hidup dan token-nya cocok.
// Kalau belum ada: pasang agent lewat SSH. Kalau sudah ada tapi token tak diketahui: baca
// /etc/mc-agent.conf lewat SSH. Port dari manager.py:ensure_agent().

import { NextResponse } from "next/server";
import { authEnabled, requireUser } from "@/lib/auth";
import { audit, dbFindHost, dbUpsertHost } from "@/lib/db";
import { confToken, installScript, sshRun, updateScript, validHostIp } from "@/lib/ssh";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 600;

type ProbeResult = {
  url: string;
  up: boolean;
  token_ok: boolean;
  code?: number;
  error?: string;
  status?: unknown;
};

async function probe(ip: string, token: string, port = 8090): Promise<ProbeResult> {
  const url = `http://${ip}:${port}`;
  try {
    const res = await fetch(`${url}/status`, {
      headers: { "X-Agent-Token": token, "User-Agent": "mc-dash/2.0" },
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        url,
        up: true,
        token_ok: false,
        code: res.status,
        error: res.status === 401 ? "token agent tidak cocok" : `HTTP ${res.status}`,
      };
    }
    return { url, up: true, token_ok: true, status: await res.json() };
  } catch (e) {
    return { url, up: false, token_ok: false, error: `${(e as Error).name}: ${(e as Error).message}` };
  }
}

export async function POST(req: Request) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (authEnabled() && me.role !== "owner") {
    return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });
  }

  let body: { host?: string; user?: string; password?: string; sshPort?: number | string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const ip = String(body.host ?? "").trim();
  if (!validHostIp(ip)) {
    return NextResponse.json({ error: "IP/host tujuan tidak valid" }, { status: 400 });
  }

  const sshPort = Number(body.sshPort ?? 22);
  if (!Number.isInteger(sshPort) || sshPort < 1 || sshPort > 65535) {
    return NextResponse.json({ error: "port SSH tidak valid (1-65535)" }, { status: 400 });
  }

  const user = String(body.user ?? "root").trim() || "root";
  const password = String(body.password ?? "");
  const saved = dbFindHost(ip);

  let probeResult = await probe(ip, saved?.token ?? "");
  let token = saved?.token ?? "";
  let note = "";
  let status: unknown = probeResult.status;

  if (probeResult.token_ok) {
    note = `agent sudah terpasang di ${ip} dan token-nya cocok`;
    if (password) {
      try {
        const res = await sshRun(ip, user, password, await updateScript(), { port: sshPort });
        note =
          res.code === 0
            ? `agent di ${ip} diperbarui ke versi dashboard ini`
            : `${note} — pembaruan agent gagal: ${res.out.trim().slice(-160)}`;
      } catch (e) {
        note += ` — pembaruan agent gagal: ${(e as Error).message}`;
      }
    }
  } else if (probeResult.up) {
    // Agent ada tapi token tidak dikenal: hanya bisa dibaca lewat SSH.
    if (!password) {
      return NextResponse.json(
        {
          ok: false,
          up: true,
          stage: "token",
          error: `agent sudah ada di ${ip}:8090 tapi token-nya tidak diketahui — isi password SSH agar dashboard bisa membacanya`,
        },
        { status: 200 },
      );
    }
    const res = await sshRun(ip, user, password, "cat /etc/mc-agent.conf", { port: sshPort });
    if (res.code !== 0) {
      audit("host.ensure", ip, "failed", { stage: "ssh" });
      return NextResponse.json({ ok: false, up: true, stage: "ssh", error: res.out.trim().slice(-300) }, { status: 200 });
    }
    token = confToken(res.out);
    probeResult = await probe(ip, token);
    if (!probeResult.token_ok) {
      return NextResponse.json(
        { ok: false, up: true, stage: "token", error: "token di /etc/mc-agent.conf tidak diterima agent" },
        { status: 200 },
      );
    }
    note = `agent sudah terpasang di ${ip} (token dibaca via SSH)`;
    status = probeResult.status;
  } else {
    // Belum ada agent sama sekali: pasang.
    if (!password) {
      return NextResponse.json(
        {
          ok: false,
          up: false,
          stage: "ssh",
          error: `belum ada agent di ${ip}:8090 — isi password SSH agar dashboard bisa memasang agent di mesin itu`,
        },
        { status: 200 },
      );
    }
    const res = await sshRun(ip, user, password, await installScript(), { port: sshPort });
    if (res.code !== 0) {
      audit("host.ensure", ip, "failed", { stage: "install" });
      return NextResponse.json({ ok: false, up: false, stage: "install", error: res.out.trim().slice(-400) }, { status: 200 });
    }
    token = confToken(res.out);
    probeResult = await probe(ip, token);
    if (!probeResult.token_ok) {
      return NextResponse.json(
        { ok: false, up: false, stage: "verify", error: `agent dipasang tapi belum menjawab: ${probeResult.error ?? ""}` },
        { status: 200 },
      );
    }
    note = `agent dipasang & diverifikasi di ${ip}:8090`;
    status = probeResult.status;
  }

  dbUpsertHost({ host: ip, url: `http://${ip}:8090`, token });
  audit("host.ensure", ip, "ok", { note });

  // Token tidak ikut dikirim ke browser.
  return NextResponse.json({ ok: true, host: ip, url: `http://${ip}:8090`, note, status });
}
