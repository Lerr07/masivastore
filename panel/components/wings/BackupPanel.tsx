"use client";

// Panel backup server. Wings build ini tidak punya endpoint backup;
// backup = tar volume oleh panel (skrip sudo terbatas).

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { SkeletonLines } from "@/components/ui/States";
import { useTasks } from "@/components/providers/TaskProvider";
import { downloadProgress } from "@/lib/xhr";

type BackupItem = { name: string; file: string; bytes: number; created: string };
type Usage = { used: number; limit: number; count: number };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

function human(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const u = ["K", "M", "G", "T"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(1)} ${u[i]}B`;
}

export function BackupPanel({ uuid, canRestore = true }: { uuid: string; canRestore?: boolean }) {
  const { show } = useToast();
  const tasks = useTasks();
  const [items, setItems] = useState<BackupItem[] | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [rows, u] = await Promise.all([
        api<BackupItem[]>(`/api/wings/backups?uuid=${encodeURIComponent(uuid)}`),
        api<Usage>(`/api/wings/backups?uuid=${encodeURIComponent(uuid)}&op=usage`).catch(() => null),
      ]);
      setItems(rows);
      setUsage(u);
    } catch (e) {
      setError((e as Error).message);
      setItems([]);
    }
  }, [uuid]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    setBusy(true);
    const id = tasks.start("Buat backup", name.trim() || undefined);
    try {
      await api(`/api/wings/backups`, {
        method: "POST",
        body: JSON.stringify({ uuid, name: name.trim() || undefined }),
      });
      tasks.finish(id);
      show("backup dibuat");
      setName("");
      void load();
    } catch (e) {
      tasks.finish(id, false, (e as Error).message);
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const restore = async (b: BackupItem) => {
    if (!confirm(`Restore ${b.name}? Isi server sekarang diganti seluruhnya.`)) return;
    setBusy(true);
    const id = tasks.start("Restore backup", b.name);
    try {
      await api(`/api/wings/backups`, {
        method: "POST",
        body: JSON.stringify({ uuid, op: "restore", file: b.file }),
      });
      tasks.finish(id);
      show("restore selesai");
    } catch (e) {
      tasks.finish(id, false, (e as Error).message);
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  // Unduh arsip lewat XHR: progres nyata, bukan tag <a> yang diam sampai selesai.
  const download = async (b: BackupItem) => {
    const id = tasks.start(`Unduh ${b.name}`, human(b.bytes));
    try {
      await downloadProgress(
        `/api/wings/backups?uuid=${encodeURIComponent(uuid)}&op=download&file=${encodeURIComponent(b.file)}`,
        b.file,
        (pct) =>
          tasks.set(
            id,
            pct !== null && pct >= 100
              ? { pct: null, detail: "menyiapkan berkas…" }
              : { pct, detail: pct === null ? `mengunduh ${human(b.bytes)}…` : `${human((b.bytes * pct) / 100)} / ${human(b.bytes)}` },
          ),
        b.bytes,
      );
      tasks.finish(id);
    } catch (e) {
      tasks.finish(id, false, (e as Error).message);
    }
  };

  const remove = async (b: BackupItem) => {
    if (!confirm(`Hapus backup ${b.name}?`)) return;
    setBusy(true);
    try {
      await api(`/api/wings/backups?uuid=${encodeURIComponent(uuid)}&file=${encodeURIComponent(b.file)}`, {
        method: "DELETE",
      });
      show("backup dihapus");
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
        <span className="mut">Backup = arsip tar seluruh volume server di node.</span>
        <span style={{ flex: 1 }} />
        {usage ? (
          <span className="mut" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
            {human(usage.used)} / {human(usage.limit)} · {usage.count} arsip
          </span>
        ) : null}
        <input
          placeholder="nama (opsional)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{ maxWidth: 220 }}
        />
        <button type="button" className="p" disabled={busy} onClick={() => void create()}>
          {busy ? "…" : "Buat backup"}
        </button>
      </div>
      {error ? (
        <p className="pad mut" style={{ color: "var(--bad)" }}>
          {error}
        </p>
      ) : null}
      {items === null ? (
        <SkeletonLines rows={4} />
      ) : items.length === 0 ? (
        <p className="pad mut">belum ada backup</p>
      ) : (
        <div className="list">
          {items.map((b) => (
            <div key={b.file} className="row">
              <div className="nm">
                <b className="mono" style={{ fontSize: 13 }}>
                  {b.name}
                </b>
                <span>
                  {human(b.bytes)} · {b.created ? new Date(b.created).toLocaleString("id-ID") : ""}
                </span>
              </div>
              <div className="btns">
                <button type="button" disabled={busy} onClick={() => void download(b)}>
                  Unduh
                </button>
                {canRestore ? (
                  <button type="button" disabled={busy} onClick={() => void restore(b)}>
                    Restore
                  </button>
                ) : null}
                <button type="button" className="d" disabled={busy} onClick={() => void remove(b)}>
                  Hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
