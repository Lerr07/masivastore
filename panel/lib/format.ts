// Format & turunan status. Semua angka yang tidak diketahui jadi "—", tidak pernah 0.
import type { AgentStatus, ServerRow } from "./types";

export const DASH = "—";

export function fmtNum(n: number | null | undefined, suffix = ""): string {
  return n === null || n === undefined || Number.isNaN(n) ? DASH : `${n}${suffix}`;
}

export function isOn(status: AgentStatus | null | undefined): boolean {
  return status?.service === "active";
}

/** Dunia sudah dimuat: service active + log "Done (". active tanpa ready = starting. */
export function isReady(status: AgentStatus | null | undefined): boolean {
  return isOn(status) && status?.ready === true;
}

/** Sudah dinyalakan tapi dunia belum selesai dimuat. */
export function isStarting(status: AgentStatus | null | undefined): boolean {
  return isOn(status) && status?.ready !== true;
}

/** Alamat yang diketik pemain ke Minecraft: domain khusus bila ada, lalu host + port publik. */
export function addrOf(row: ServerRow): string {
  // Port publik (yang dibuka router/NAT) yang dipakai pemain, bukan port listen
  // internal node. Urutan: laporan agent → alokasi tersimpan → port listen.
  const pub = row.status?.public_port ?? row.public_port ?? row.status?.port ?? row.port;
  if (row.domain) {
    return pub && pub !== 25565 ? `${row.domain}:${pub}` : row.domain;
  }
  const host =
    row.status?.host ??
    row.host ??
    String(row.url ?? "").replace(/^https?:\/\//, "").split(":")[0];
  return pub ? `${host}:${pub}` : host;
}

export function meterCls(pct: number | null | undefined): "" | "warn" | "bad" {
  if (pct === null || pct === undefined) return "";
  if (pct >= 90) return "bad";
  if (pct >= 75) return "warn";
  return "";
}

export function playersOf(row: ServerRow): string[] {
  const p = row.status?.players;
  return Array.isArray(p) ? p : [];
}

export function tpsOf(status: AgentStatus | null | undefined): number | null {
  const t = status?.tps;
  return Array.isArray(t) && t.length ? t[0] : null;
}

export function playersLabel(players: string[], max: number | undefined): string {
  const n = players.length;
  return max ? `${n}/${max}` : String(n);
}

export function ago(input: string | undefined): string {
  const t = Date.parse(String(input ?? "").replace(" ", "T"));
  if (Number.isNaN(t)) return String(input ?? DASH);
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 1) return "baru saja";
  if (m < 60) return `${m} menit lalu`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} jam lalu`;
  return `${Math.round(h / 24)} hari lalu`;
}

/** Uptime ringkas dari `since` systemd (agent sudah mengirim waktu WIB). */
export function upSince(value: unknown): string {
  if (!value || value === "n/a") return "";
  const t = Date.parse(
    String(value)
      .replace(/^\w+\s+/, "")
      .replace(" ", "T"),
  );
  if (Number.isNaN(t)) return String(value);
  const sec = Math.max(0, (Date.now() - t) / 1000);
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${d ? `${d} hr ` : ""}${d || h ? `${h} j ` : ""}${m} m`;
}

/** Throughput jaringan: KiB/s di bawah 1024, MiB/s di atasnya. */
export function rate(value: number | null | undefined): string {
  if (value === null || value === undefined) return DASH;
  return value >= 1024 ? `${(value / 1024).toFixed(1)} MiB/s` : `${value.toFixed(1)} KiB/s`;
}

/** Ringkasan 4 angka untuk summary strip — dihitung sekali, bukan di dalam JSX. */
export function summarize(rows: ServerRow[], metrics: Record<string, { mem_used?: number | null; mem_limit?: number | null }>) {
  const alive = rows.filter((r) => isOn(r.status));
  const players = rows.reduce((a, r) => a + playersOf(r).length, 0);

  let used = 0;
  let limit = 0;
  for (const r of rows) {
    const m = metrics[r.id];
    used += m?.mem_used ?? r.status?.mem_used ?? 0;
    limit += m?.mem_limit ?? r.status?.mem_limit ?? 0;
  }

  const tpsValues = alive.map((r) => tpsOf(r.status)).filter((v): v is number => v !== null);
  const tps = tpsValues.length ? tpsValues.reduce((a, b) => a + b, 0) / tpsValues.length : null;

  return { up: alive.length, total: rows.length, players, used, limit, tps };
}
