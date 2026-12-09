// Klien panel → Wings. Wings menerima perintah lewat REST-nya sendiri di
// :8080 dengan auth `Bearer <token>` (token node mentah, beda dengan arah
// Wings→panel yang memakai `<token_id>.<token>`).
//
// Hanya subset yang panel butuhkan: buat/hapus server, power, command,
// dan ambil status/state untuk UI.

import { getNodeConfig } from "./wings-db";

const DEFAULT_TIMEOUT_MS = 15_000;

function baseUrl(): string {
  return process.env.WINGS_URL ?? "http://127.0.0.1:8080";
}

async function wingsFetch<T>(path: string, init: RequestInit): Promise<T> {
  const cfg = getNodeConfig();
  if (!cfg) throw new Error("Node Wings belum dikonfigurasi (token kosong).");
  const res = await fetch(`${baseUrl()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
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
export function wingsCreateServer(uuid: string, startOnCompletion = false) {
  return wingsFetch(`/api/servers`, {
    method: "POST",
    body: JSON.stringify({ uuid, start_on_completion: startOnCompletion }),
  });
}

export function wingsDeleteServer(uuid: string) {
  return wingsFetch(`/api/servers/${uuid}`, { method: "DELETE" });
}

export type WingsPowerAction = "start" | "stop" | "restart" | "kill";

export function wingsPower(uuid: string, action: WingsPowerAction, waitSeconds = 10) {
  return wingsFetch(`/api/servers/${uuid}/power`, {
    method: "POST",
    body: JSON.stringify({ action, wait_seconds: waitSeconds }),
  });
}

/** Kirim perintah ke console (mis. "say halo"). */
export function wingsSendCommand(uuid: string, command: string) {
  return wingsFetch(`/api/servers/${uuid}/commands`, {
    method: "POST",
    body: JSON.stringify({ commands: [command] }),
  });
}

/** Paksa Wings menarik ulang config server dari panel. */
export function wingsSyncServer(uuid: string) {
  return wingsFetch(`/api/servers/${uuid}/sync`, { method: "POST", body: "{}" });
}

/**
 * Jalankan ulang install script egg (memakai env terbaru). Wings mengunduh jar
 * versi baru tanpa menyentuh dunia/plugin; berlaku untuk ganti versi MC.
 */
export function wingsReinstallServer(uuid: string) {
  return wingsFetch(`/api/servers/${uuid}/reinstall`, { method: "POST", body: "{}" });
}

export type WingsServerState = {
  state: string;
  is_running: boolean;
  uptime: number;
  memory_bytes: number;
  disk_bytes: number;
  cpu_absolute: number;
};

export function wingsServerState(uuid: string): Promise<WingsServerState> {
  return wingsFetch<WingsServerState>(`/api/servers/${uuid}`, { method: "GET" });
}

export function wingsServerLogs(uuid: string, lines = 100): Promise<{ data: string[] }> {
  return wingsFetch<{ data: string[] }>(`/api/servers/${uuid}/logs?size=${lines}`, { method: "GET" });
}

/** Health-check node untuk tombol "uji koneksi" di panel. */
export function wingsSystemInfo(): Promise<unknown> {
  return wingsFetch(`/api/system`, { method: "GET" });
}
