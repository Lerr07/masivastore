"use client";

// Proses panjang (unggah, unduh, pasang mod, ganti versi) tampil di satu dock
// bawah-kanan: klien bisa melihat sampai mana, dan mengecilkannya jadi pil
// tanpa menghentikan proses. State hidup di provider supaya minimize tidak
// membuang tugas yang sedang jalan.

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

export type TaskState = "run" | "ok" | "err";
export type Task = { id: number; label: string; detail?: string; pct: number | null; state: TaskState };

type Patch = { pct?: number | null; detail?: string; label?: string };
type Ctx = {
  /** Mulai tugas; pct null = tak tentu (bar bergerak tanpa angka). */
  start: (label: string, detail?: string) => number;
  set: (id: number, patch: Patch) => void;
  finish: (id: number, ok?: boolean, detail?: string) => void;
};

const TaskContext = createContext<Ctx | null>(null);

export function TaskProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [min, setMin] = useState(false);
  const seq = useRef(0);

  const start = useCallback((label: string, detail?: string) => {
    const id = ++seq.current;
    setTasks((prev) => [...prev.slice(-4), { id, label, detail, pct: null, state: "run" }]);
    return id;
  }, []);

  const set = useCallback((id: number, patch: Patch) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  const finish = useCallback((id: number, ok = true, detail?: string) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, state: ok ? "ok" : "err", pct: ok ? 100 : t.pct, detail: detail ?? t.detail } : t)),
    );
    // Gagal dibiarkan lebih lama: pesan galat perlu waktu dibaca.
    setTimeout(() => setTasks((prev) => prev.filter((t) => t.id !== id)), ok ? 4000 : 15000);
  }, []);

  const value = useMemo<Ctx>(() => ({ start, set, finish }), [start, set, finish]);
  const running = tasks.filter((t) => t.state === "run");

  return (
    <TaskContext.Provider value={value}>
      {children}
      {tasks.length ? (
        <section className={`tasks${min ? " min" : ""}`} aria-label="Proses berjalan" aria-live="polite">
          <div className="tasks-h">
            <b>
              {running.length
                ? `${running.length} proses`
                : tasks.some((t) => t.state === "err")
                  ? "ada yang gagal"
                  : "selesai"}
            </b>
            <div className="btns">
              <button type="button" onClick={() => setMin((v) => !v)} aria-label={min ? "Buka daftar proses" : "Kecilkan daftar proses"}>
                {min ? "buka" : "kecilkan"}
              </button>
              {running.length === 0 ? (
                <button type="button" className="ghost" onClick={() => setTasks([])} aria-label="Tutup">
                  ×
                </button>
              ) : null}
            </div>
          </div>
          {min ? null : (
            <ul className="tasks-l">
              {tasks.map((t) => (
                <li key={t.id} className={t.state}>
                  <div className="tasks-t">
                    <b>{t.label}</b>
                    {t.detail ? <span className="mut">{t.detail}</span> : null}
                    {t.pct !== null ? <span className="mono pct">{Math.round(t.pct)}%</span> : null}
                  </div>
                  <div className="tasks-bar" data-ind={t.pct === null ? "1" : undefined}>
                    <i style={{ width: t.pct === null ? "100%" : `${Math.max(2, Math.min(100, t.pct))}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </TaskContext.Provider>
  );
}

export function useTasks(): Ctx {
  const ctx = useContext(TaskContext);
  if (!ctx) throw new Error("useTasks harus dipakai di dalam <TaskProvider>");
  return ctx;
}
