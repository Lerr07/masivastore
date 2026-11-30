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

type Target = Pick<ServerRecord, "url" | "token">;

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

export async function callAgent<T>(
  srv: Target,
  apiPath: string,
  opts: { body?: unknown; timeoutMs?: number; method?: string } = {},
): Promise<T> {
  const { body, timeoutMs = 15_000, method } = opts;
  const url = srv.url.replace(/\/+$/, "") + apiPath;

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

  let res: RawRes;
  try {
    res = await rawRequest(url, { method: method ?? (body === undefined ? "GET" : "POST"), headers, body: payload, timeoutMs });
  } catch (e) {
    const err = e as Error;
    const kind = err.message.startsWith("timeout ") ? err.message : `${err.name}: ${err.message}`;
    throw new AgentError(kind, 504);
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
  const url = srv.url.replace(/\/+$/, "") + apiPath;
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
