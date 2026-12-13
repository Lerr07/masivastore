"use client";

// Jejak aktivitas server: aksi panel + jadwal (tabel audit, target = uuid).
// Bukan log konsol — itu ada di tab Konsol.

import { useEffect, useState } from "react";
import { SkeletonLines } from "@/components/ui/States";

type Entry = { id: number; ts: string; action: string; target: string | null; result: string; detail: string | null };

const LABEL: Record<string, string> = {
  "wings.server.start": "server dinyalakan",
  "wings.server.stop": "server dihentikan",
  "wings.server.restart": "server di-restart",
  "wings.server.kill": "server di-kill",
  "wings.server.rename": "nama server diubah",
  "wings.server.settings": "pengaturan server diubah",
  "wings.backup.create": "backup dibuat",
  "wings.backup.restore": "backup di-restore",
  "wings.backup.delete": "backup dihapus",
  "wings.backup.download": "backup diunduh",
  "wings.files.write": "berkas disimpan",
  "wings.files.delete": "berkas dihapus",
  "wings.files.zip": "arsip dibuat",
  "wings.files.unzip": "arsip diekstrak",
  "wings.mods.install": "mod/plugin dipasang",
  "wings.mods.delete": "mod/plugin dihapus",
  "wings.mods.update": "mod/plugin diperbarui",
  "wings.schedule.create": "jadwal ditambah",
  "wings.schedule.toggle": "jadwal diubah",
  "wings.schedule.delete": "jadwal dihapus",
  "wings.server.grant": "akses pengguna ditambah",
  "wings.server.revoke": "akses pengguna dicabut",
  "wings.props.write": "pengaturan server diubah",
  "wings.server.update": "pengaturan server diubah",
};

export function ActivityPanel({ uuid }: { uuid: string }) {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(`/api/wings/activity?uuid=${encodeURIComponent(uuid)}`, { cache: "no-store" });
        const j = (await res.json().catch(() => ({}))) as { rows?: Entry[]; error?: string };
        if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
        setRows(j.rows ?? []);
      } catch (e) {
        setError((e as Error).message);
        setRows([]);
      }
    })();
  }, [uuid]);

  if (error) return <p className="pad mut" style={{ color: "var(--bad)" }}>{error}</p>;
  if (rows === null) return <SkeletonLines rows={6} />;
  if (rows.length === 0) return <p className="pad mut">belum ada aktivitas</p>;

  return (
    <div className="list">
      {rows.filter((r) => LABEL[r.action]).map((r) => (
        <div key={r.id} className="row">
          <div className="nm">
            <b style={{ fontSize: 13 }}>{LABEL[r.action] ?? r.action}</b>
            <span>
              {new Date(r.ts).toLocaleString("id-ID")}
              {r.result !== "ok" ? ` · ${r.result}` : ""}
            </span>
          </div>
          <span className="mut mono" style={{ fontSize: 11.5, marginLeft: "auto", maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {r.detail ?? ""}
          </span>
        </div>
      ))}
    </div>
  );
}
