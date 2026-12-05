"use client";

// Banner progres provisioning: satu-satunya tempat progres dibaca, jadi tetap
// kelihatan di tab mana pun. Datanya dari /api/provision/status (SQLite), bukan
// dari state halaman — tutup tab, buka lagi, progresnya masih benar.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { usePolling } from "@/hooks/usePolling";

type Progress = {
  id: number;
  pct: number;
  phase: string;
  status: "running" | "done" | "failed";
  failed: boolean;
  error?: string | null;
  ts: string;
  ended_at?: string | null;
};

const RECENT_MS = 20_000;

export function ProvisionBanner() {
  const router = useRouter();
  // Interval ikut keadaan: 1.5s hanya saat job berjalan. Saat tidak ada job,
  // 20s cukup untuk menangkap job yang dimulai dari tab lain — sebelumnya banner
  // ini menembak /api/provision/status 40x/menit selamanya tanpa job apa pun.
  const [ms, setMs] = useState(20_000);
  const { data } = usePolling<{ progress: Progress | null }>("/api/provision/status", ms);
  const progress = data?.progress ?? null;

  const running = progress?.status === "running";
  useEffect(() => {
    setMs(running ? 1_500 : 20_000);
  }, [running]);

  if (!progress) return null;

  const ended = progress.ended_at ? Date.parse(progress.ended_at) : 0;
  const recent = !running && ended > 0 && Date.now() - ended < RECENT_MS;
  if (!running && !recent) return null;

  const pct = Math.max(2, Math.min(100, progress.pct ?? 0));
  const failed = progress.status === "failed";

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        marginBottom: 14,
        border: "1px solid var(--line)",
        borderRadius: "var(--r)",
        background: "var(--panel)",
        overflow: "hidden",
      }}
    >
      <div style={{ height: 3, background: "var(--line)" }}>
        <div
          style={{
            height: "100%",
            width: `${pct}%`,
            background: failed ? "var(--bad)" : "var(--accent)",
            transition: "width 600ms ease",
          }}
        />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 14px" }}>
        <b style={{ fontVariantNumeric: "tabular-nums", fontSize: 13 }}>{Math.round(progress.pct)}%</b>
        <span style={{ fontSize: 12.5, color: failed ? "var(--bad)" : "var(--ink-2)", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {progress.phase || "menyiapkan…"}
        </span>
        <button
          type="button"
          className="ghost"
          style={{ marginLeft: "auto" }}
          onClick={() => router.push("/new")}
        >
          lihat progres
        </button>
      </div>
    </div>
  );
}
