"use client";

// Jadwal berkala server: backup / start / stop / restart.
// Dijalankan worker di dalam proses panel (lib/scheduler.ts), bukan browser —
// jadi menutup tab tidak menghentikan jadwal.

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { SkeletonLines } from "@/components/ui/States";

type Row = {
  id: number;
  action: "backup" | "start" | "stop" | "restart";
  every_min: number;
  enabled: number;
  last_run: number | null;
  next_run: number;
  last_error: string | null;
};

const ACTIONS = ["backup", "start", "stop", "restart"] as const;

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

const when = (ms: number | null) => (ms ? new Date(ms).toLocaleString("id-ID") : "—");

export function SchedulesPanel({ uuid }: { uuid: string }) {
  const { show } = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [action, setAction] = useState<Row["action"]>("backup");
  const [every, setEvery] = useState(60);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ rows: Row[] }>(`/api/wings/schedules?uuid=${encodeURIComponent(uuid)}`);
      setRows(r.rows);
    } catch (e) {
      show((e as Error).message, "err");
      setRows([]);
    }
  }, [uuid, show]);

  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    setBusy(true);
    try {
      await api("/api/wings/schedules", { method: "POST", body: JSON.stringify({ uuid, action, every_min: every }) });
      show("jadwal ditambahkan");
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (r: Row) => {
    setBusy(true);
    try {
      await api("/api/wings/schedules", { method: "PATCH", body: JSON.stringify({ id: r.id, enabled: !r.enabled }) });
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const drop = async (r: Row) => {
    if (!confirm(`Hapus jadwal ${r.action} tiap ${r.every_min} menit?`)) return;
    setBusy(true);
    try {
      await api(`/api/wings/schedules?id=${r.id}`, { method: "DELETE" });
      show("jadwal dihapus");
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="fm-bar">
        <select value={action} onChange={(e) => setAction(e.target.value as Row["action"])}>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <label className="mut" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
          tiap
          <input
            type="number"
            min={action === "backup" ? 60 : 5}
            max={10080}
            value={every}
            onChange={(e) => setEvery(Number(e.target.value))}
            style={{ width: 80 }}
          />
          menit
        </label>
        <button type="button" className="p" disabled={busy} onClick={() => void add()}>
          Tambah jadwal
        </button>
        <span style={{ flex: 1 }} />
        <span className="mut" style={{ fontSize: 12 }}>
          dijalankan panel, bukan browser
        </span>
      </div>

      {rows === null ? (
        <SkeletonLines rows={3} />
      ) : rows.length === 0 ? (
        <p className="pad mut">belum ada jadwal</p>
      ) : (
        <div className="list">
          {rows.map((r) => (
            <div key={r.id} className="row">
              <div className="nm">
                <b className="mono" style={{ fontSize: 12.5 }}>
                  {r.action} · tiap {r.every_min} menit
                </b>
                <span>
                  berikutnya {when(r.next_run)}
                  {r.last_run ? ` · terakhir ${when(r.last_run)}` : ""}
                  {r.enabled ? "" : " · nonaktif"}
                </span>
                {r.last_error ? (
                  <span style={{ color: "var(--bad)", fontSize: 12 }}>{r.last_error}</span>
                ) : null}
              </div>
              <div className="btns">
                <button type="button" disabled={busy} onClick={() => void toggle(r)}>
                  {r.enabled ? "Nonaktifkan" : "Aktifkan"}
                </button>
                <button type="button" className="d" disabled={busy} onClick={() => void drop(r)}>
                  Hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="pad mut" style={{ fontSize: 12 }}>
        Backup otomatis berhenti sendiri kalau kuota backup penuh.
      </p>
    </div>
  );
}
