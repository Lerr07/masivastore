"use client";

// Umpan balik aksi (start/stop/kirim perintah). Menggantikan toast()/pop() global:
// state-nya di provider, bukan variabel modul yang bisa bocor antar-render.

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

type Kind = "ok" | "err";
type Item = { id: number; message: string; kind: Kind };

type Ctx = { show: (message: string, kind?: Kind) => void };

const ToastContext = createContext<Ctx | null>(null);

const DURATION_MS = 4400;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const seq = useRef(0);

  const show = useCallback((message: string, kind: Kind = "ok") => {
    const id = ++seq.current;
    setItems((prev) => [...prev.slice(-2), { id, message, kind }]);
    setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== id)), DURATION_MS);
  }, []);

  const value = useMemo<Ctx>(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" aria-atomic="true">
        {items.map((item, index) => (
          <div
            key={item.id}
            className={`toast show${item.kind === "err" ? " err" : ""}`}
            style={{ bottom: `${16 + (items.length - 1 - index) * 52}px` }}
          >
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): Ctx {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast harus dipakai di dalam <ToastProvider>");
  return ctx;
}
