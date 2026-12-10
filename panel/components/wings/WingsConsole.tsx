"use client";

// Panel konsol + statistik untuk satu server Wings. Semua data datang dari
// WebSocket daemon; tidak ada polling ke panel.

import { useEffect, useRef, useState } from "react";
import { useWingsConsole } from "./useWingsConsole";
import type { WsStats } from "./useWingsConsole";

const mb = (n: number) => `${Math.round(n / 1048576)} MB`;

export function WingsConsole({ uuid, name }: { uuid: string; name: string }) {
  const { lines, stats, state, ready, error, command, reconnect } = useWingsConsole(uuid);
  const [cmd, setCmd] = useState("");
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  const s: WsStats | null = stats;
  const dot = ready ? (state === "running" ? "doton" : "dot") : "dotbad";

  return (
    <div className="stack">
      <div className="ctrl-bar">
        <div className="ctrl-state">
          <span className={`dot ${dot}`} />
          <b>{ready ? state : "menyambung…"}</b>
          {s ? (
            <span className="mut">
              · {mb(s.memory_bytes)} · cpu {s.cpu_absolute.toFixed(1)}%
              {s.uptime ? ` · ${Math.floor(s.uptime / 60000)}m` : ""}
            </span>
          ) : null}
        </div>
        {/* Tombol daya TIDAK diulang di sini. Kepala halaman sudah punya
            Start/Restart/Stop/Kill; dua set yang identik berjarak 122px pada
            satu layar memaksa pengguna memilih di antara dua kontrol yang
            sama. Bar ini hanya menyatakan keadaan. */}
      </div>

      {error ? (
        <div className="banner">
          {error} <button type="button" onClick={() => void reconnect()}>coba lagi</button>
        </div>
      ) : null}

      <div
        ref={boxRef}
        className="console"
        style={{ height: 320, overflowY: "auto", fontFamily: "ui-monospace, monospace", fontSize: 12, lineHeight: 1.5 }}
        aria-label={`Konsol ${name}`}
      >
        {lines.length === 0 ? <div className="mut">(belum ada keluaran — tekan Start)</div> : null}
        {lines.map((l, i) => (
          <div key={i}>{l || "\u00a0"}</div>
        ))}
      </div>

      <form
        className="fm-bar"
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
    </div>
  );
}
