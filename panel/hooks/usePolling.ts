"use client";

// Satu poller untuk satu endpoint. Menggantikan pola setInterval + MET_BUSY global:
// - tidak menumpuk request kalau respons lebih lambat dari interval (busy guard)
// - berhenti saat tab tidak terlihat, langsung menyegarkan saat tab kembali
// - data terakhir dipertahankan saat error (tidak berkedip ke kosong)
// - cleanup bersih, jadi tidak ada timer yatim setelah unmount

import { useCallback, useEffect, useState } from "react";

export type Polling<T> = {
  data: T | null;
  error: string | null;
  loading: boolean;
  refresh: () => void;
  /** Waktu (ms) poll sukses terakhir — sumber teks "diperbarui N dtk lalu". */
  lastAt: number | null;
};

export function usePolling<T>(url: string | null, intervalMs: number): Polling<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const [lastAt, setLastAt] = useState<number | null>(null);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    let busy = false;

    const run = async (force = false) => {
      if (busy) return;
      // Guard tab tersembunyi hanya untuk pengulangan. Fetch pertama harus selalu
      // jalan — kalau tidak, tab yang dibuka di latar belakang tidak pernah termuat.
      if (!force && document.hidden) return;
      busy = true;
      try {
        const res = await fetch(url, { cache: "no-store" });
        const json = await res.json().catch(() => ({ error: "respons bukan JSON" }));
        if (!res.ok) throw new Error(json?.error ?? `HTTP ${res.status}`);
        if (alive) {
          setData(json as T);
          setError(null);
          setLastAt(Date.now());
        }
      } catch (e) {
        if (alive) setError((e as Error).message);
      } finally {
        busy = false;
        if (alive) setLoading(false);
      }
    };

    void run(true);
    const timer = setInterval(() => void run(), intervalMs);
    const onVisible = () => {
      if (!document.hidden) void run(true);
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [url, intervalMs, nonce]);

  return { data, error, loading, refresh, lastAt };
}
