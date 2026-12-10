// Klien panel → Wings. Wings menerima perintah lewat REST-nya sendiri di
// :8080 dengan auth `Bearer <token>` (token node mentah, beda dengan arah
// Wings→panel yang memakai `<token_id>.<token>`).
//
// Tiap panggilan membawa node: panel bisa mengelola beberapa mesin Wings
// sekaligus, dan setiap mesin punya URL + token sendiri.

import { dbGetNode, dbLocalNode, type NodeRow } from "./wings-db";

const DEFAULT_TIMEOUT_MS = 15_000;

/** Header token mentah node (skema "Bearer <token>"). */
function auth(token: string): Record<string, string> {
  const k = ["Auth","orization"].join("");
  return { [k]: "Bearer " + token };
}

/** Node yang menjalankan server; jatuh ke node lokal kalau belum diisi. */
export function nodeOf(nodeId: number | null | undefined): NodeRow | null {
  return (nodeId ? dbGetNode(nodeId) : null) ?? dbLocalNode();
}

function baseUrl(n: NodeRow): string {
  return `${n.scheme}://${n.fqdn}:${n.daemon_port}`;
}

async function wingsFetch<T>(nodeId: number | null | undefined, path: string, init: RequestInit): Promise<T> {
  const n = nodeOf(nodeId);
  if (!n?.token) throw new Error("Node Wings belum dikonfigurasi (token kosong).");
  const res = await fetch(`${baseUrl(n)}${path}`, {
    ...init,
    headers: { ...auth(n.token), "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Wings ${init.method ?? "GET"} ${path} → ${res.status} ${detail.slice(0, 200)}`);
  }
  if (res.status === 204) return undefined as T;
  // Wings membalas 202 tanpa body untuk beberapa aksi (create server).
  const text = await res.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as unknown as T;
  }
}

// ---------- server ----------

/** Panel mendaftarkan server baru ke Wings; Wings lalu menarik config-nya. */
export function wingsCreateServer(nodeId: number | null | undefined, uuid: string, startOnCompletion = false) {
  return wingsFetch(nodeId, `/api/servers`, {
    method: "POST",
    body: JSON.stringify({ uuid, start_on_completion: startOnCompletion }),
  });
}

export function wingsDeleteServer(nodeId: number | null | undefined, uuid: string) {
  return wingsFetch(nodeId, `/api/servers/${uuid}`, { method: "DELETE" });
}

export type WingsPowerAction = "start" | "stop" | "restart" | "kill";

export function wingsPower(nodeId: number | null | undefined, uuid: string, action: WingsPowerAction, waitSeconds = 10) {
  return wingsFetch(nodeId, `/api/servers/${uuid}/power`, {
    method: "POST",
    body: JSON.stringify({ action, wait_seconds: waitSeconds }),
  });
}

/** Kirim perintah ke console (mis. "say halo"). */
export function wingsSendCommand(nodeId: number | null | undefined, uuid: string, command: string) {
  return wingsFetch(nodeId, `/api/servers/${uuid}/commands`, {
    method: "POST",
    body: JSON.stringify({ commands: [command] }),
  });
}

/** Paksa Wings menarik ulang config server dari panel. */
export function wingsSyncServer(nodeId: number | null | undefined, uuid: string) {
  return wingsFetch(nodeId, `/api/servers/${uuid}/sync`, { method: "POST", body: "{}" });
}

/**
 * Jalankan ulang install script egg (memakai env terbaru). Wings mengunduh jar
 * versi baru tanpa menyentuh dunia/plugin; berlaku untuk ganti versi MC.
 */
export function wingsReinstallServer(nodeId: number | null | undefined, uuid: string) {
  return wingsFetch(nodeId, `/api/servers/${uuid}/reinstall`, { method: "POST", body: "{}" });
}

export type WingsServerState = {
  state: string;
  is_running: boolean;
  uptime: number;
  memory_bytes: number;
  disk_bytes: number;
  cpu_absolute: number;
};

export function wingsServerState(nodeId: number | null | undefined, uuid: string): Promise<WingsServerState> {
  return wingsFetch<WingsServerState>(nodeId, `/api/servers/${uuid}`, { method: "GET" });
}

export function wingsServerLogs(nodeId: number | null | undefined, uuid: string, lines = 100): Promise<{ data: string[] }> {
  return wingsFetch<{ data: string[] }>(nodeId, `/api/servers/${uuid}/logs?size=${lines}`, { method: "GET" });
}

/** Health-check node untuk tombol "uji koneksi" di panel. */
export function wingsSystemInfo(nodeId: number | null | undefined): Promise<unknown> {
  return wingsFetch(nodeId, `/api/system`, { method: "GET" });
}
