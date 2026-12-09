"use client";

// Ringkasan 4 angka + sparkline TPS.
// Riwayat TPS tetap di memori browser (40 sampel) seperti versi lama — belum ada DB,
// jadi tidak diklaim sebagai riwayat permanen.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useServers } from "@/components/providers/ServersProvider";
import { DASH, isOn, summarize } from "@/lib/format";
import { Sparkline } from "./Sparkline";

const MAX_SAMPLES = 40;

export function SummaryStrip() {
  const { rows, metrics, lastAt } = useServers();
  const s = summarize(rows, metrics);
  const [hist, setHist] = useState<number[]>([]);

  useEffect(() => {
    if (s.tps === null) return;
    setHist((prev) => [...prev, s.tps as number].slice(-MAX_SAMPLES));
  }, [s.tps]);

  // Agent sudah mengirim tiga jendela TPS (1m/5m/15m). Selama riwayat poll belum
  // cukup, jendela itu yang digambar — nyata dari agent, bukan data karangan, dan
  // sel sparkline tidak lagi kosong di 10 detik pertama.
  const windows = useMemo(() => {
    const alive = rows.filter((r) => isOn(r.status));
    if (!alive.length) return [];
    const out: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const values = alive
        .map((r) => r.status?.tps?.[i])
        .filter((v): v is number => typeof v === "number");
      if (values.length) out.push(values.reduce((a, b) => a + b, 0) / values.length);
    }
    return out;
  }, [rows]);

  const series = hist.length >= 2 ? hist : windows;
  const label = hist.length >= 2 ? `TPS · ${hist.length} polling terakhir` : "TPS · 1m / 5m / 15m";

  // Ticker 1 dtk supaya "diperbarui N dtk lalu" bergerak sendiri tanpa re-poll.
  const [, setNow] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const freshSec = lastAt ? Math.max(0, Math.floor((Date.now() - lastAt) / 1000)) : null;
  const allUp = s.total > 0 && s.up === s.total;
  const allDown = s.total > 0 && s.up === 0;
  const down = s.total - s.up;
  const fresh = freshSec !== null ? ` · diperbarui ${freshSec} dtk lalu` : "";
  // Tiga keadaan, tiga warna: semua hidup = netral, sebagian mati = amber,
  // semua mati = merah. Satu merah hanya untuk "gangguan".
  const cls = !s.total || allUp ? "sumline" : allDown ? "sumline bad" : "sumline warn";

  return (
    <>
      <p className={cls}>
        {!s.total ? (
          "Belum ada server terdaftar"
        ) : allUp ? (
          <>
            Rack tenang · {s.up}/{s.total} hidup{fresh}
          </>
        ) : allDown ? (
          <>
            Rack berhenti · 0/{s.total} hidup{fresh} ·{" "}
            <Link href="/servers?masalah=1">periksa</Link>
          </>
        ) : (
          <>
            {s.up}/{s.total} hidup ·{" "}
            <Link href="/servers?masalah=1">{down} butuh perhatian</Link>
            {fresh}
          </>
        )}
      </p>
      <div className="strip">
      <div className="stat">
        <span>Server hidup</span>
        <b className={!s.total ? "" : s.up === s.total ? "up" : s.up === 0 ? "down" : "warn"}>
          {s.total ? `${s.up}/${s.total}` : DASH}
        </b>
      </div>
      <div className="stat">
        <span>Pemain online</span>
        <b>{s.total ? s.players : DASH}</b>
      </div>
      <div className="stat">
        <span>RAM terpakai</span>
        <b title={s.total && !s.used ? "tidak ada server hidup yang melaporkan RAM" : undefined}>
          {s.used ? (
            <>
              {s.used} <i>/ {s.limit} MB</i>
            </>
          ) : (
            DASH
          )}
        </b>
      </div>
      <div className="stat">
        <span>TPS rata-rata</span>
        <b
          className={s.tps === null ? "" : s.tps < 15 ? "down" : "up"}
          title={s.tps === null && s.total ? "tidak ada server hidup yang melaporkan TPS" : undefined}
        >
          {s.tps === null ? DASH : s.tps.toFixed(1)}
        </b>
      </div>
      <div className="spark">
        <span>{label}</span>
        <Sparkline values={series} />
      </div>
      </div>
    </>
  );
}
