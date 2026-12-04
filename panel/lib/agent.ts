// Satu-satunya pintu ke agent.py. Menggantikan manager.py:call().
// Semua panggilan lewat sini supaya header token, timeout, dan bentuk error konsisten.

import http from "node:http";
import https from "node:https";

import type { ServerRecord } from "./types";

export class AgentError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "AgentError";
    this.status = status;
  }
}

type Target = Pick<ServerRecord, "url" | "token"> & { host?: string };

type RawRes = { status: number; text: string };

/**
 * fetch() global memakai undici dengan headersTimeout bawaan 300 detik.
 * Itu memutus /provision yang memang butuh >5 menit (unduh jar, pasang mod,
 * tunggu server siap) dan errornya muncul sebagai "TypeError: fetch failed".
 * Jadi panggilan JSON ke agent pakai node:http dengan timeout eksplisit saja.
 */
function rawRequest(
  url: string,
  opts: { method: string; headers: Record<string, string>; body?: string; timeoutMs: number },
): Promise<RawRes> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(u, { method: opts.method, headers: opts.headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", reject);
    });
    req.setTimeout(opts.timeoutMs, () => {
      req.destroy(new Error(`timeout ${Math.round(opts.timeoutMs / 1000)}s`));
    });
    req.on("error", reject);
    if (opts.body !== undefined) req.write(opts.body);
    req.end();
  });
}

/**
 * Panel hanya punya satu port yang diteruskan NAT ke node (8090). Agent
 * per-server (8091+) hidup di host yang sama, jadi dipanggil lewat relai
 * node: /s/<port>/<path>. Tanpa ini url :8091 mustahil dihubungi dari panel
 * (NAT hairpin mati) dan port itu bisa tersambung ke penyewa lain.
 */
function relayPath(url: string): string | null {
  const u = new URL(url);
  const port = Number(u.port || "80");
  if (port <= 8090) return null;
  return `/s/${port}${u.pathname}${u.search}`;
}

/**
 * Panel dan node bisa berada di mesin yang sama di balik NAT provider (VPS ini:
 * eth0 10.10.0.187, IP publik 173.212.202.60 tidak ada di antarmuka). Dari
 * dalam VPS, memanggil IP publiknya sendiri menggantung sampai timeout karena
 * hairpin NAT mati. Bila panel tahu IP publik nodenya (MC_NODE_PUBLIC_IP),
 * alamat itu ditukar ke loopback — jalur tetap sama, hanya lompatannya lokal.
 * Panel di mesin lain tidak set env ini, jadi tetap memakai IP publik.
 */
function reachableHost(hostname: string): string {
  const pub = process.env.MC_NODE_PUBLIC_IP?.trim();
  return pub && hostname === pub ? "127.0.0.1" : hostname;
}

export async function callAgent<T>(
  srv: Target,
  apiPath: string,
  opts: { body?: unknown; timeoutMs?: number; method?: string } = {},
): Promise<T> {
  const { body, timeoutMs = 15_000, method } = opts;
  const relay = relayPath(srv.url);
  // Node yang sudah meneruskan (port <= 8090) atau target yang memang bukan
  // agent per-server: apa adanya.
  const base = new URL(srv.url);
  base.hostname = reachableHost(base.hostname);
  const url = relay ? `http://${reachableHost(new URL(srv.url).hostname)}:8090${relay}${apiPath}` : base.href.replace(/\/+$/, "") + apiPath;

  const headers: Record<string, string> = {
    "X-Agent-Token": srv.token,
    "User-Agent": "mc-dash/2.0",
  };
  let payload: string | undefined;
  if (body !== undefined) {
    payload = JSON.stringify(body);
    headers["Content-Type"] = "application/json";
    headers["Content-Length"] = String(Buffer.byteLength(payload));
  }

  const send = (target: string) =>
    rawRequest(target, { method: method ?? (body === undefined ? "GET" : "POST"), headers, body: payload, timeoutMs });

  let res: RawRes;
  try {
    res = await send(url);
  } catch (e) {
    // ponytail: agent per-server dengar di 0.0.0.0:8091 tapi hanya port panel
    // yang diteruskan NAT, jadi IP publik tak bisa dihubungi dari mesin itu
    // sendiri. Coba loopback; kalau panel di mesin lain, ini gagal cepat.
    // ponytail: hanya percobaan kedua. Kalau host-nya nama (mis. laporan
    // socket.gethostname() dari agent) port 8090 tertutup NAT, 127.0.0.1 panel
    // bukan mesin itu — jangan buang 15 detik untuk itu.
    const loop = new URL(url);
    loop.hostname = reachableHost(srv.host && /^[0-9.]+$/.test(srv.host) ? srv.host : "127.0.0.1");
    try {
      if (loop.href === url) throw e;
      res = await send(loop.href);
    } catch {
      const err = e as Error;
      const kind = err.message.startsWith("timeout ") ? err.message : `${err.name}: ${err.message}`;
      throw new AgentError(`${kind} (${new URL(url).host})`, 504);
    }
  }

  if (res.status < 200 || res.status >= 300) {
    let msg = `HTTP ${res.status}`;
    try {
      const j = JSON.parse(res.text) as { error?: string };
      if (j?.error) msg = j.error;
    } catch {
      /* body bukan JSON — pakai kode status saja */
    }
    throw new AgentError(res.status === 401 ? "token agent tidak cocok" : msg, res.status);
  }

  return JSON.parse(res.text) as T;
}

/** Teruskan respons mentah (untuk unduhan/streaming) tanpa menampung di memori. */
export async function streamFromAgent(
  srv: Target,
  apiPath: string,
  timeoutMs = 600_000,
): Promise<Response> {
  const relay = relayPath(srv.url);
  const base = new URL(srv.url);
  base.hostname = reachableHost(base.hostname);
  const url = relay ? `http://${reachableHost(new URL(srv.url).hostname)}:8090${relay}${apiPath}` : base.href.replace(/\/+$/, "") + apiPath;
  try {
    return await fetch(url, {
      headers: { "X-Agent-Token": srv.token, "User-Agent": "mc-dash/2.0" },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (e) {
    throw new AgentError(`${(e as Error).name}: ${(e as Error).message}`, 504);
  }
}
