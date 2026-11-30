"use client";

// Pemilih server untuk halaman tingkat atas (Mods, Backups).
// Agent yang tidak merespons ditandai, supaya tidak jadi teka-teki saat data kosong.

import type { ServerRow } from "@/lib/types";

export function ServerSelect({
  rows,
  value,
  onChange,
  label = "Server",
}: {
  rows: ServerRow[];
  value: string;
  onChange: (id: string) => void;
  label?: string;
}) {
  return (
    <div className="set" style={{ minWidth: 260, maxWidth: 420 }}>
      <label htmlFor="srv-select">{label}</label>
      <select id="srv-select" value={value} onChange={(e) => onChange(e.target.value)}>
        {rows.map((row) => (
          <option key={row.id} value={row.id}>
            {row.name}
            {row.status ? "" : " (tak terjangkau)"}
          </option>
        ))}
      </select>
    </div>
  );
}
