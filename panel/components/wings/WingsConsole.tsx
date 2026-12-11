"use client";

// Konsol + statistik satu server Wings, bentuk Pterodactyl: konsol di kolom
// utama, sidebar Address/Uptime/CPU/Memory/Disk di kanan, grafik di bawah
// konsol. Semua angka dari WebSocket daemon (frame `stats`), bukan polling.

import { useEffect, useRef, useState } from "react";
import { useWingsConsole } from "./useWingsConsole";
import type { WsStats } from "./useWingsConsole";

const MIB = 1048576;
const GIB = 1073741824;

/** 125.41 MiB / 4 GiB — satuan dipilih dari besarnya angka. */
function bytes(n: number | undefined): string {
  if (!n || n <= 0) return "0 MiB";
  if (n >= GIB) return `${(n / GIB).toFixed(2)} GiB`;
  return `${(n / MIB).toFixed(2)} MiB`;
}

/** 1h 20m 5s — tanpa komponen nol di depan. */
function duration(ms: number | undefined): string {
  if (!ms || ms <= 0) return "0h 0m 0s";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return [d ? `${d}h` : "", h ? `${h}j` : "", `${m}m ${s % 60}s`].filter(Boolean).join(" ");
}

/** Baris sidebar: label kiri, angka + meter opsional kanan. */
function Row({ label, value, meter }: { label: string; value: React.ReactNode; meter?: number }) {
  const pct = meter === undefined ? undefined : Math.max(0, Math.min(100, meter));
  return (
    <div className="res-row">
      <dt>{label}</dt>
      <dd>
        <b>{value}</b>
        {pct === undefined ? null : (
          <span className={`meter${pct >= 90 ? " bad" : pct >= 75 ? " warn" : ""}`}>
            <i style={{ width: `${pct}%` }} />
          </span>
        )}
      </dd>
    </div>
  );
}

/** Sparkline sederhana: cukup untuk 60 sampel, tanpa pustaka grafik. */
function Spark({ series, max, label, unit }: { series: number[]; max?: number; label: string; unit: string }) {
  const peak = Math.max(max ?? 0, ...series, 1);
  const pts = series
    .map((v, i) => {
      const x = (i / Math.max(1, series.length - 1)) * 100;
      const y = 100 - (Math.min(v, peak) / peak) * 100;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
  const last = series.length ? series[series.length - 1] : 0;
  return (
    <div className="spark">
      <div className="spark-head">
        <span>{label}</span>
        <b>{unit === "%" ? `${last.toFixed(2)}%` : `${last.toFixed(0)} ${unit}`}</b>
      </div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={pts || "0,100 100,100"} />
      </svg>
    </div>
  );
}

export function WingsConsole({
  uuid,
  name,
  address,
  memoryMb,
  diskMb,
}: {
  uuid: string;
  name: string;
  address: string;
  memoryMb: number;
  diskMb: number;
}) {
  const { lines, stats, state, ready, error, command, reconnect } = useWingsConsole(uuid);
  const [cmd, setCmd] = useState("");
  const boxRef = useRef<HTMLDivElement | null>(null);

  // Riwayat untuk grafik. Socket hanya mengirim sampel terakhir, jadi cincin
  // 60 entri disimpan di ref (tanpa memicu render) dan `tick` memaksa render.
  const hist = useRef({ cpu: [] as number[], mem: [] as number[], net: [] as number[] });
  const prevNet = useRef<number | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    const el = boxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  useEffect(() => {
    if (!stats) return;
    const h = hist.current;
    h.cpu = [...h.cpu, stats.cpu_absolute].slice(-60);
    h.mem = [...h.mem, stats.memory_bytes / MIB].slice(-60);
    const total = (stats.network?.rx_bytes ?? 0) + (stats.network?.tx_bytes ?? 0);
    const delta = prevNet.current === null ? 0 : Math.max(0, total - prevNet.current);
    prevNet.current = total;
    h.net = [...h.net, delta / 1024].slice(-60);
    setTick((t) => t + 1);
  }, [stats]);

  // Wings mengirim ulir ber-ANSI ([93m…). Tanpa dibuang, konsol penuh
  // "[0m[33m[1m" yang menenggelamkan baris log sebenarnya.
  const clean = (l: string) => l.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "");

  const s: WsStats | null = stats;
  const dot = ready ? (state === "running" ? "doton" : "dot") : "dotbad";
  const memPct = s && memoryMb > 0 ? (s.memory_bytes / (memoryMb * MIB)) * 100 : 0;
  const diskPct = s?.disk_bytes && diskMb > 0 ? (s.disk_bytes / (diskMb * MIB)) * 100 : 0;

  return (
    <div className="ptero">
      <div className="ptero-main">
        <div className="ctrl-bar">
          <div className="ctrl-state">
            <span className={`dot ${dot}`} />
            <b>{ready ? state : "menyambung…"}</b>
            {s ? (
              <span className="mut">
                · cpu {s.cpu_absolute.toFixed(1)}% · {bytes(s.memory_bytes)}
              </span>
            ) : null}
          </div>
        </div>

        {error ? (
          <div className="banner">
            {error} <button type="button" onClick={() => void reconnect()}>coba lagi</button>
          </div>
        ) : null}

        <div
          ref={boxRef}
          className="console"
          style={{ height: 420, overflowY: "auto", fontFamily: "ui-monospace, monospace", fontSize: 12, lineHeight: 1.5 }}
          aria-label={`Konsol ${name}`}
        >
          {lines.length === 0 ? <div className="mut">(belum ada keluaran — tekan Start)</div> : null}
          {lines.map((l, i) => (
            <div key={i}>{clean(l) || "\u00a0"}</div>
          ))}
        </div>

        <form
          className="fm-bar"
          style={{ marginTop: 12 }}
          onSubmit={(e) => {
            e.preventDefault();
            const v = cmd.trim();
            if (!v) return;
            command(v);
            setCmd("");
          }}
        >
          <input
            value={cmd}
            onChange={(e) => setCmd(e.target.value)}
            placeholder={ready ? "kirim perintah ke konsol…" : "menunggu koneksi"}
            disabled={!ready}
            aria-label="Perintah konsol"
          />
          <button type="submit" disabled={!ready}>
            Kirim
          </button>
        </form>

        <div className="spark-grid">
          <Spark series={hist.current.cpu} max={100} label="CPU Load" unit="%" />
          <Spark series={hist.current.mem} max={memoryMb || undefined} label="Memory" unit="MiB" />
          <Spark series={hist.current.net} label="Network" unit="KiB/s" />
        </div>
      </div>

      <aside className="det-side">
        <section className="panel">
          <div className="ph2">
            <h2>Status</h2>
            <span className="s">{ready ? state : "—"}</span>
          </div>
          <div className="pad">
            <dl className="res">
              <Row label="Address" value={<span className="mono">{address}</span>} />
              <Row label="Uptime" value={duration(s?.uptime)} />
              <Row label="CPU Load" value={`${(s?.cpu_absolute ?? 0).toFixed(2)}%`} meter={s?.cpu_absolute} />
              <Row
                label="Memory"
                value={`${bytes(s?.memory_bytes)} / ${memoryMb >= 1024 ? `${(memoryMb / 1024).toFixed(0)} GiB` : `${memoryMb} MiB`}`}
                meter={memPct}
              />
              <Row
                label="Disk"
                value={
                  diskMb > 0
                    ? `${bytes(s?.disk_bytes)} / ${diskMb >= 1024 ? `${(diskMb / 1024).toFixed(0)} GiB` : `${diskMb} MiB`}`
                    : bytes(s?.disk_bytes)
                }
                meter={diskMb > 0 ? diskPct : undefined}
              />
              <Row
                label="Network"
                value={
                  <span className="mono">
                    ↓ {bytes(s?.network?.rx_bytes)} · ↑ {bytes(s?.network?.tx_bytes)}
                  </span>
                }
              />
            </dl>
          </div>
        </section>
      </aside>
    </div>
  );
}
