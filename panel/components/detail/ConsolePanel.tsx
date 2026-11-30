"use client";

// Console: permukaan kerja utama (DESIGN.md "Detail view").
// Posisi baca dipertahankan — hanya ikut ke bawah bila pembaca memang sudah di dasar.
// Perintah RCON (seperti `list`) tidak ditulis Minecraft ke latest.log, jadi
// input `> cmd` dan balasannya disisipkan langsung ke tampilan log di dalam konsol.

import { useEffect, useMemo, useRef, useState } from "react";
import { useServers } from "@/components/providers/ServersProvider";
import { jpost } from "@/lib/api";

const BOTTOM_SLACK_PX = 40;

type CmdEntry = {
  eid: number;
  anchorLine: string | null;
  anchorOccur: number;
  cmd: string;
  lines: string[];
  error?: boolean;
  pending?: boolean;
};

function lineClass(line: string): "g" | "e" | "w" | "i" {
  if (/joined the game|left the game|Done \(|Starting minecraft server|Stopping the server/.test(line)) return "g";
  if (/\b(ERROR|Exception|Caused by|FATAL)\b/.test(line)) return "e";
  if (/\bWARN\b/.test(line)) return "w";
  return "i";
}

export function ConsolePanel({
  id,
  log,
  running,
  since,
}: {
  id: string;
  log: string[];
  running: boolean;
  since?: string;
}) {
  const { refresh } = useServers();
  const [cmd, setCmd] = useState("");
  const [sending, setSending] = useState(false);
  const [entries, setEntries] = useState<CmdEntry[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const preRef = useRef<HTMLPreElement | null>(null);
  const stickRef = useRef(true);
  const nextIdRef = useRef(1);
  const genRef = useRef(0);

  useEffect(() => {
    setEntries([]);
    setHistIdx(-1);
  }, [id]);

  // Dengarkan scroll untuk tahu apakah pembaca sedang di dasar.
  useEffect(() => {
    const el = preRef.current;
    if (!el) return;
    const onScroll = () => {
      stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_SLACK_PX;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  // Penanda proses: agent melaporkan kapan service terakhir start (`since`).
  // Nilainya berubah saat restart, jadi itu sumber kebenaran — bukan tebakan dari
  // isi log, yang bisa tergeser keluar dari jendela 120 baris.
  const sinceRef = useRef<string | undefined>(since);
  useEffect(() => {
    const changed = sinceRef.current !== since;
    sinceRef.current = since;
    if (changed) {
      genRef.current += 1;
      setEntries([]);
    }
  }, [id, since]);

  const entriesSig = entries.map((e) => `${e.eid}:${e.lines.length}:${e.pending ? 1 : 0}`).join(",");
  const signature = `${log.length}\u0000${log[log.length - 1] ?? ""}\u0000${entriesSig}`;
  useEffect(() => {
    const el = preRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [signature]);

  // Gabungkan baris log server dengan transkrip perintah RCON di posisi kronologisnya.
  const rendered = useMemo(() => {
    const out: Array<{ key: string; cls: "g" | "e" | "w" | "i" | "cmd" | "out"; text: string }> = [];
    const matched = new Set<number>();
    const counts = new Map<string, number>();

    for (let i = 0; i < log.length; i++) {
      const line = log[i];
      const occ = (counts.get(line) ?? 0) + 1;
      counts.set(line, occ);
      out.push({ key: `l-${i}`, cls: lineClass(line), text: line });

      for (const e of entries) {
        if (e.anchorLine === line && e.anchorOccur === occ) {
          matched.add(e.eid);
          out.push({ key: `c-${e.eid}`, cls: "cmd", text: `> ${e.cmd}` });
          if (e.pending) {
            out.push({ key: `p-${e.eid}`, cls: "i", text: "…" });
          } else {
            e.lines.forEach((ol, j) =>
              out.push({ key: `o-${e.eid}-${j}`, cls: e.error ? "e" : "out", text: ol }),
            );
          }
        }
      }
    }

    for (const e of entries) {
      if (matched.has(e.eid)) continue;
      // Tanpa jangkar (log masih kosong) → tampil di akhir. Dengan jangkar yang
      // sudah hilang → perintah itu bagian dari masa lalu: jangan dipindah ke
      // baris terbaru, cukup dibuang.
      if (e.anchorLine !== null) continue;
      out.push({ key: `c-${e.eid}`, cls: "cmd", text: `> ${e.cmd}` });
      if (e.pending) {
        out.push({ key: `p-${e.eid}`, cls: "i", text: "…" });
      } else {
        e.lines.forEach((ol, j) =>
          out.push({ key: `o-${e.eid}-${j}`, cls: e.error ? "e" : "out", text: ol }),
        );
      }
    }
    return out;
  }, [log, entries]);

  const send = async () => {
    const text = cmd.trim();
    if (!text || sending) return;

    const anchorLine = log.length ? log[log.length - 1] : null;
    const anchorOccur = anchorLine ? log.filter((x) => x === anchorLine).length : 0;
    const eid = nextIdRef.current++;

    stickRef.current = true;
    setCmd("");
    setHistIdx(-1);
    setSending(true);
    setEntries((prev) => [...prev.slice(-29), { eid, anchorLine, anchorOccur, cmd: text, lines: [], pending: true }]);

    try {
      const res = await jpost<{ output?: string }>(`/api/server/${encodeURIComponent(id)}/action`, {
        action: "cmd",
        cmd: text,
      });
      const raw = (res.output ?? "").replace(/\r\n/g, "\n").trimEnd();
      const lines = raw ? raw.split("\n") : ["(perintah dijalankan — tidak ada keluaran)"];
      const gen = genRef.current;
      setEntries((prev) =>
        gen !== genRef.current ? prev : prev.map((e) => (e.eid === eid ? { ...e, pending: false, lines } : e)),
      );
      setTimeout(refresh, 700);
    } catch (err) {
      setEntries((prev) =>
        prev.map((e) => (e.eid === eid ? { ...e, pending: false, error: true, lines: [(err as Error).message] } : e)),
      );
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      void send();
      return;
    }
    if (e.key === "ArrowUp" && entries.length) {
      e.preventDefault();
      const next = Math.min(entries.length - 1, histIdx + 1);
      setHistIdx(next);
      setCmd(entries[entries.length - 1 - next].cmd);
    } else if (e.key === "ArrowDown" && histIdx >= 0) {
      e.preventDefault();
      const next = histIdx - 1;
      setHistIdx(next);
      setCmd(next < 0 ? "" : entries[entries.length - 1 - next].cmd);
    }
  };

  return (
    <div className="term">
      <div className="term-bar">
        <span className={running ? "dot on" : "dot"} aria-hidden="true" />
        <b>Minecraft server</b>
        <span className="s">{running ? "Server berjalan" : "Server berhenti"}</span>
        <span className="term-meta">{log.length} baris terakhir · auto-refresh 5s</span>
      </div>

      <pre className="term-log" ref={preRef} tabIndex={0} aria-label="Log server">
        {rendered.length === 0 ? (
          <span className="i">—</span>
        ) : (
          rendered.map((item) => (
            <span
              key={item.key}
              className={item.cls === "cmd" || item.cls === "out" ? undefined : item.cls}
              style={
                item.cls === "cmd"
                  ? { color: "#6ddba6", fontWeight: 600 }
                  : item.cls === "out"
                    ? { color: "#e6eff8" }
                    : undefined
              }
            >
              {item.text}
              {"\n"}
            </span>
          ))
        )}
      </pre>

      <div className="term-in">
        <span className="ps">container@minecraft~</span>
        <input
          type="text"
          value={cmd}
          onChange={(e) => setCmd(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ketik perintah server…"
          aria-label="Perintah konsol server"
        />
        <button type="button" className="p" onClick={() => void send()} disabled={sending || !cmd.trim()}>
          Kirim
        </button>
      </div>
    </div>
  );
}
