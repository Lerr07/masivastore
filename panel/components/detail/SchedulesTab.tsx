"use client";

// Tab Schedules: buat/hapus jadwal otomatis (backup, restart, perintah konsol).
// Penjadwal berjalan di agent; pilih frekuensi lewat tombol preset.

import { useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorBanner } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { ServerRow } from "@/lib/types";

type Schedule = {
  name: string;
  action: string; // "backup" | "restart" | "command"
  cron: string;
  arg?: string;
};

type Payload = { schedules?: Schedule[] };

const PRESETS = [
  { label: "Tiap jam", cron: "0 * * * *" },
  { label: "Tiap 6 jam", cron: "0 */6 * * *" },
  { label: "Tiap 12 jam", cron: "0 */12 * * *" },
  { label: "Tiap hari 00:00", cron: "0 0 * * *" },
  { label: "Tiap minggu (Sen 00:00)", cron: "0 0 * * 1" },
  { label: "Tiap bulan (tgl 1, 00:00)", cron: "0 0 1 * *" },
];

const CRON_LABEL: Record<string, string> = Object.fromEntries(
  PRESETS.map((p) => [p.cron, p.label]),
);

export function SchedulesTab({ row }: { row: ServerRow }) {
  const { confirm, ui } = useConfirmDialog();
  const base = `/api/server/${encodeURIComponent(row.id)}`;
  const { data, error, loading, reload } = useFetch<Payload>(`${base}/schedules`);
  const { show } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", action: "backup", cron: "0 0 * * *", arg: "" });

  const schedules = data?.schedules ?? [];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("new");
    void jpost(`${base}/schedules`, { op: "save", ...form })
      .then((res) => show((res as { output?: string }).output || "jadwal disimpan"))
      .catch((err: unknown) => show(`gagal: ${(err as Error).message}`, "err"))
      .finally(() => {
        setBusy(null);
        setForm({ name: "", action: "backup", cron: "0 0 * * *", arg: "" });
        setTimeout(reload, 600);
      });
  };

  const remove = async (name: string) => {
    if (
      !(await confirm({
        title: `Hapus jadwal ${name}?`,
        detail: "Jadwal berhenti berjalan. Server tidak disentuh.",
        confirmLabel: "Hapus jadwal",
        destructive: true,
      }))
    )
      return;
    setBusy(name);
    void jpost(`${base}/schedules`, { op: "delete", name })
      .then((res) => show((res as { output?: string }).output || "jadwal dihapus"))
      .catch((err: unknown) => show(`gagal: ${(err as Error).message}`, "err"))
      .finally(() => {
        setBusy(null);
        setTimeout(reload, 600);
      });
  };

  return (
    <>
      {ui}
    <Panel title="Schedules" sub={schedules.length ? `${schedules.length} jadwal` : undefined}>
      {error ? (
        <div className="pad">
          <ErrorBanner message={`Jadwal tidak terbaca: ${error}`} onRetry={reload} />
        </div>
      ) : null}

      {/* Form buat jadwal baru */}
      <form className="pad" onSubmit={submit} style={{ display: "grid", gap: 8 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            className="inp"
            placeholder="Nama jadwal (opsional)"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            style={{ flex: "1 1 160px" }}
          />
          <select
            className="inp"
            value={form.action}
            onChange={(e) => setForm({ ...form, action: e.target.value })}
            style={{ flex: "0 1 130px" }}
          >
            <option value="backup">Backup</option>
            <option value="restart">Restart</option>
            <option value="command">Perintah</option>
          </select>
        </div>
        {form.action === "command" ? (
          <input
            className="inp"
            placeholder="Perintah konsol (mis. say halo)"
            value={form.arg}
            onChange={(e) => setForm({ ...form, arg: e.target.value })}
          />
        ) : null}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {PRESETS.map((p) => (
            <button
              key={p.cron}
              type="button"
              className={`btn ${form.cron === p.cron ? "primary" : "ghost"}`}
              style={{ fontSize: 12, padding: "2px 8px" }}
              onClick={() => setForm({ ...form, cron: p.cron })}
            >
              {p.label}
            </button>
          ))}
          <button className="btn primary" type="submit" disabled={busy !== null} style={{ marginLeft: "auto" }}>
            {busy === "new" ? "Menyimpan…" : "Tambah jadwal"}
          </button>
        </div>
      </form>

      {loading && schedules.length === 0 ? (
        <div className="pad">
          <div className="skel" style={{ width: "60%" }} />
        </div>
      ) : schedules.length === 0 ? (
        <EmptyState
          title="Belum ada jadwal"
          message="Buat jadwal di atas: backup otomatis, restart otomatis, atau perintah konsol terjadwal."
        />
      ) : (
        <ul className="list">
          {schedules.map((s) => (
            <li key={s.name}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontWeight: 600 }}>{s.name}</b>
                <span className="mut" style={{ marginLeft: 8 }}>
                  {s.action}{s.arg ? ` · ${s.arg}` : ""} · {CRON_LABEL[s.cron] ?? s.cron}
                </span>
              </span>
              <button
                type="button"
                className="d"
                disabled={busy !== null}
                title={`Hapus ${s.name}`}
                onClick={() => remove(s.name)}
              >
                {busy === s.name ? "…" : "Hapus"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
    </>
  );
}