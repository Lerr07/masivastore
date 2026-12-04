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
  via?: "lan" | "ssh";
};

/* Agent mengikat 0.0.0.0:8090, tapi VPS ini di balik NAT bersama: hanya port
   yang diteruskan yang bisa dijangkau panel. Kalau ip:8090 gagal, coba lagi
   lewat loopback host itu — hasilnya sama, yang beda cuma jalur jaringan. */
const PROBE_HOSTS = (ip: string) => [ip, "127.0.0.1"];

async function probe(
  ip: string,
  token: string,
  port = 8090,
  opts: { viaSsh?: boolean } = {},
): Promise<ProbeResult> {
  /* viaSsh: probe dijalankan DI DALAM host lewat ssh (curl ke 127.0.0.1), bukan dari
     panel. Perlu kalau 8090 tidak diteruskan NAT — lihat probeViaSsh(). */
  if (opts.viaSsh) return probeViaSsh(ip, token, port);
  let last: ProbeResult = { url: "", up: false, token_ok: false, error: "belum dicoba" };
  for (const host of PROBE_HOSTS(ip)) {
    last = await probeHost(host, token, port);
    if (last.up) return { ...last, via: host === ip ? "lan" : "ssh" };
  }
  return last;
}

/* curl dari dalam host: -s -o /dev/null -w %{http_code}. 200 = token oke. */
async function probeViaSsh(ip: string, token: string, port: number): Promise<ProbeResult> {
  const url = `http://127.0.0.1:${port}`;
  /* user selalu root: skrip ini hanya butuh membaca status agent, dan root pasti bisa.
     Memakai user dari form berisiko gagal (sudo NOPASSWD belum tentu ada) dan
     kegagalannya terbaca seolah token yang salah. */
  const r = await sshRun(ip, "root", "", `curl -s -o /dev/null -w '%{http_code}' -m 5 -H 'X-Agent-Token: ${token}' ${url}/status`);
  const code = Number(r.out.trim().split("\n").pop());
  if (r.code !== 0 && !code) return { url, up: false, token_ok: false, error: r.out.trim().slice(-200) };
  return {
    url,
    up: code > 0,
    token_ok: code === 200,
    code: code || undefined,
    via: "ssh",
    error: code === 200 ? undefined : code === 401 ? "token agent tidak cocok" : `HTTP ${code}`,
  };
}

async function probeHost(ip: string, token: string, port: number): Promise<ProbeResult> {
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

/* installScript()/updateScript() membaca agent.py dari disk; kalau env MC_AGENT_SOURCE
   salah, promise-nya reject di luar try mana pun dan Next balas HTML — UI lalu bilang
   "respons bukan JSON". Diganti 500 JSON yang menyebut sebabnya. */
function fail(e: unknown): NextResponse {
  const msg = e instanceof Error ? e.message : String(e);
  return NextResponse.json(
    { ok: false, up: false, stage: "source", error: msg },
    { status: 500 },
  );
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

  let token = saved?.token ?? "";
  /* Urutan: (1) ip:8090 langsung, (2) loopback host itu — 8090 lazimnya tak
     diteruskan NAT, jadi tanpa (2) agent yang hidup terlihat "belum menjawab". */
  let probeResult = await probe(ip, token);
  if (!probeResult.up && token === "") {
    const viaConf = await sshRun(ip, user, password, "cat /etc/mc-agent.conf", { port: sshPort });
    const t = confToken(viaConf.out);
    if (t) probeResult = await probe(ip, t, 8090, { viaSsh: true });
    token = t || token;
  }
  let note = "";
  let status: unknown = probeResult.status;

  if (probeResult.token_ok) {
    note = `agent sudah terpasang di ${ip} dan token-nya cocok`;
    if (password) {
      try {
        let res: Awaited<ReturnType<typeof sshRun>>;
        try {
          res = await sshRun(ip, user, password, await updateScript(), { port: sshPort });
        } catch (e) {
          return fail(e);
        }
        note =
          res.code === 0
            ? `agent di ${ip} diperbarui ke versi dashboard ini`
            : `${note} — pembaruan agent gagal: ${res.out.trim().slice(-160)}`;
      } catch (e) {
        note += ` — pembaruan agent gagal: ${(e as Error).message}`;
      }
    }
  } else if (probeResult.up) {
    // Agent ada tapi token tidak diketahui: hanya bisa dibaca lewat SSH (kunci dulu).
    const res = await sshRun(ip, user, password, "cat /etc/mc-agent.conf", { port: sshPort });
    if (res.code !== 0) {
      audit("host.ensure", ip, "failed", { stage: "ssh" });
      const hint =
        res.code === 255 && !password
          ? ` — SSH lewat kunci gagal; isi password SSH untuk membaca token via password`
          : "";
      return NextResponse.json(
        { ok: false, up: true, stage: "ssh", error: res.out.trim().slice(-300) + hint },
        { status: 200 },
      );
    }
    token = confToken(res.out);
    /* Dua jalur: dari panel (8090 sudah diteruskan) lalu dari dalam host. Yang
       kedua yang menentukan — "tidak diterima agent" sebelumnya muncul hanya
       karena jalur pertama satu-satunya yang dicoba. */
    probeResult = await probe(ip, token);
    if (!probeResult.token_ok) probeResult = await probe(ip, token, 8090, { viaSsh: true });
    if (!probeResult.token_ok) {
      return NextResponse.json(
        {
          ok: false,
          up: true,
          stage: "token",
          error: `token di /etc/mc-agent.conf tidak diterima agent (${probeResult.error ?? "tanpa sebab"})`,
        },
        { status: 200 },
      );
    }
    note = `agent sudah terpasang di ${ip} (token dibaca via SSH)`;
    status = probeResult.status;
  } else {
    // Belum ada agent sama sekali: pasang. Password kosong bukan berarti tak bisa SSH —
    // sshRun() memakai BatchMode=yes alias kunci; minta password hanya kalau kunci gagal.
    let res: Awaited<ReturnType<typeof sshRun>>;
    try {
      res = await sshRun(ip, user, password, await installScript(), { port: sshPort });
    } catch (e) {
      audit("host.ensure", ip, "failed", { stage: "source" });
      return fail(e);
    }
    if (res.code !== 0) {
      audit("host.ensure", ip, "failed", { stage: "install" });
      /* code 255 = ssh sendiri yang gagal (kunci ditolak/tak ada), bukan skripnya.
         Itu satu-satunya kondisi di mana password membantu. */
      const hint =
        res.code === 255 && !password
          ? ` — SSH lewat kunci gagal; isi password SSH untuk mencoba jalur password`
          : "";
      return NextResponse.json(
        { ok: false, up: false, stage: "install", error: res.out.trim().slice(-400) + hint },
        { status: 200 },
      );
    }
    token = confToken(res.out);
    // 8090 sering tak diteruskan NAT; probe dari panel gagal walau agent hidup.
    probeResult = await probe(ip, token, 8090, { viaSsh: true });
    if (!probeResult.token_ok) {
      return NextResponse.json(
        {
          ok: false,
          up: false,
          stage: "verify",
          error: `agent dipasang tapi belum menjawab: ${probeResult.error ?? ""} (dicek dari dalam host)`,
        },
        { status: 200 },
      );
    }
    note = `agent dipasang & diverifikasi di ${ip}:8090 (via SSH)`;
    status = probeResult.status;
  }

  /* url tetap ip:8090 (dipakai callAgent). Kalau jalur itu tertutup NAT, pemanggilan
     berikutnya akan gagal — ditandai lewat note, bukan url palsu. */
  dbUpsertHost({ host: ip, url: `http://${ip}:8090`, token });
  audit("host.ensure", ip, "ok", { note });

  // Token tidak ikut dikirim ke browser.
  return NextResponse.json({ ok: true, host: ip, url: `http://${ip}:8090`, note, status });
}
