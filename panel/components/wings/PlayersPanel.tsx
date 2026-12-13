"use client";

// Tab Pemain: siapa yang online sekarang, siapa operator, kapan terakhir aktif.
// Datanya dari berkas server sendiri (usercache, ops, playerdata, latest.log).

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/ui/Panel";
import { SkeletonRows } from "@/components/ui/States";

type Row = { name: string; uuid: string; online: boolean; op: boolean; last_seen: string | null };

export function PlayersPanel({ uuid }: { uuid: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [online, setOnline] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/wings/players?uuid=${encodeURIComponent(uuid)}`, { cache: "no-store" });
      const j = (await res.json().catch(() => ({}))) as { players?: Row[]; online?: number; error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setRows(j.players ?? []);
      setOnline(j.online ?? 0);
    } catch (e) {
      setError((e as Error).message);
      setRows([]);
    }
  }, [uuid]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 30_000);
    return () => clearInterval(t);
  }, [load]);

  const seen = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" }) : "—";

  return (
    <Panel
      title="Pemain"
      sub={rows === null ? "memuat…" : `${online} online · ${rows.length} tercatat`}
      right={
        <button type="button" className="ghost" onClick={() => void load()}>
          Muat ulang
        </button>
      }
    >
      {error ? (
        <p className="pad mut" style={{ color: "var(--bad)" }}>
          {error}
        </p>
      ) : rows === null ? (
        <SkeletonRows rows={5} cols={4} />
      ) : rows.length === 0 ? (
        <p className="pad mut">belum ada pemain tercatat — masuk ke server dulu</p>
      ) : (
        <div className="list">
          {rows.map((r) => (
            <div key={r.uuid} className="row">
              <span className={`dot ${r.online ? "doton" : "dot"}`} />
              <div className="nm">
                <b style={{ fontSize: 13 }}>
                  {r.name}
                  {r.op ? <span className="chip" style={{ marginLeft: 8 }}>OP</span> : null}
                </b>
                <span className="mono">{r.uuid}</span>
              </div>
              <span className="mut" style={{ fontSize: 11.5, whiteSpace: "nowrap" }}>
                {r.online ? "online" : `terakhir ${seen(r.last_seen)}`}
              </span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
