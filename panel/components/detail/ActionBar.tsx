"use client";

// Start / Restart / Stop. Aksi destruktif (stop) tetap dikonfirmasi eksplisit —
// PRODUCT.md prinsip 3. Aksi dikirim ke agent, tidak menyentuh registry.

import { useState } from "react";
import { useServers } from "@/components/providers/ServersProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { jpost } from "@/lib/api";

type Action = "start" | "restart" | "stop";

const LABEL: Record<Action, string> = { start: "Start", restart: "Restart", stop: "Stop" };

export function ActionBar({ id, running }: { id: string; running: boolean }) {
  const { refresh } = useServers();
  const { show } = useToast();
  const [busy, setBusy] = useState<Action | null>(null);

  const run = async (action: Action) => {
    if (busy) return;
    if (action === "stop" && !window.confirm("Stop server ini? Pemain akan terputus.")) return;

    setBusy(action);
    try {
      const res = await jpost<{ output?: string }>(`/api/server/${encodeURIComponent(id)}/action`, { action });
      show(`${action} ok${res.output ? `: ${String(res.output).slice(0, 80)}` : ""}`);
      // Beri waktu systemd mengubah state sebelum membaca ulang status.
      setTimeout(refresh, 900);
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="ctrl-bar">
      <div className="btns">
        <button type="button" className="p" onClick={() => void run("start")} disabled={busy !== null || running}>
          {busy === "start" ? "…" : LABEL.start}
        </button>
        <button type="button" onClick={() => void run("restart")} disabled={busy !== null || !running}>
          {busy === "restart" ? "…" : LABEL.restart}
        </button>
        <button type="button" className="d" onClick={() => void run("stop")} disabled={busy !== null || !running}>
          {busy === "stop" ? "…" : LABEL.stop}
        </button>
      </div>
      <span className="mut">{running ? "server sedang berjalan" : "server berhenti"}</span>
    </div>
  );
}
