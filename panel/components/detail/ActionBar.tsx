"use client";

// Start / Restart / Stop. Aksi destruktif (stop) tetap dikonfirmasi eksplisit —
// PRODUCT.md prinsip 3. Aksi dikirim ke agent, tidak menyentuh registry.
//
// Dulu: tombol jadi "…", tiga kontrol disabled, lalu 120 detik sunyi tanpa
// apa pun di layar sampai toast di pojok. Sekarang keadaan aksi punya satu
// baris sendiri di bar kontrol — nama aksi, kata fase, dan detik berjalan —
// dan kegagalan berhenti di situ sampai ditutup, bukan menguap.

import { useEffect, useRef, useState } from "react";
import { useServers } from "@/components/providers/ServersProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { jpost } from "@/lib/api";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";

type Action = "start" | "restart" | "stop";

const LABEL: Record<Action, string> = { start: "Start", restart: "Restart", stop: "Stop" };
const PHASE: Record<Action, string> = {
  start: "menyalakan server",
  restart: "memulai ulang server",
  stop: "menghentikan server",
};

export function ActionBar({ id, running }: { id: string; running: boolean }) {
  const { refresh } = useServers();
  const { confirm, ui } = useConfirmDialog();
  const { show } = useToast();
  const [busy, setBusy] = useState<Action | null>(null);
  const [last, setLast] = useState<Action>("start");
  const [elapsed, setElapsed] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!busy) {
      if (timer.current) clearInterval(timer.current);
      timer.current = null;
      return;
    }
    setElapsed(0);
    timer.current = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => {
      if (timer.current) clearInterval(timer.current);
      timer.current = null;
    };
  }, [busy]);

  const run = async (action: Action) => {
    if (busy) return;
    if (
      action === "stop" &&
      !(await confirm({
        title: "Stop server ini?",
        detail: "Pemain akan terputus. Server berhenti, world tetap aman — bisa dinyalakan lagi dari sini.",
        confirmLabel: "Stop server",
        destructive: true,
      }))
    )
      return;

    setFailure(null);
    setLast(action);
    setBusy(action);
    try {
      const res = await jpost<{ output?: string }>(`/api/server/${encodeURIComponent(id)}/action`, { action });
      show(`${action} ok${res.output ? `: ${String(res.output).slice(0, 80)}` : ""}`);
      // Beri waktu systemd mengubah state sebelum membaca ulang status.
      setTimeout(refresh, 900);
    } catch (e) {
      setFailure(`${(e as Error).message} — server mungkin masih dalam keadaan sebelumnya; buka Status untuk memastikan.`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="ctrl-bar">
      {ui}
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

      {busy ? (
        <p className="ctrl-state" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          {PHASE[busy]}… <b>{elapsed}s</b>
          <span className="mut"> — agent punya waktu sampai 120 detik.</span>
        </p>
      ) : null}

      {failure ? (
        <p className="ctrl-state bad" role="alert">
          {LABEL[last]} gagal: {failure}
          <button type="button" className="ghost" onClick={() => setFailure(null)} style={{ marginLeft: 8 }}>
            tutup
          </button>
        </p>
      ) : (
        <span className="mut">{running ? "server sedang berjalan" : "server berhenti"}</span>
      )}
    </div>
  );
}
