"use client";

// Satu sumber kebenaran untuk daftar server + angka live.
// Menggantikan global SERVERS / hist / MET_BUSY di index.html: sidebar dan
// halaman membaca state yang sama, jadi tidak ada polling ganda.

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { usePolling } from "@/hooks/usePolling";
import { useMetrics } from "@/hooks/useMetrics";
import type { Metrics, ServerRow } from "@/lib/types";

type Ctx = {
  rows: ServerRow[];
  metrics: Record<string, Metrics>;
  error: string | null;
  loading: boolean;
  refresh: () => void;
  /** Poll status sukses terakhir (ms); null sebelum pertama kali. */
  lastAt: number | null;
  role: "owner" | "member";
};

const ServersContext = createContext<Ctx | null>(null);

export function ServersProvider({ children, role = "owner" }: { children: ReactNode; role?: "owner" | "member" }) {
  const { data, error, loading, refresh, lastAt } = usePolling<{ servers: ServerRow[] }>("/api/servers", 5000);
  const rows = useMemo(() => data?.servers ?? [], [data]);

  const idKey = rows.map((r) => r.id).join("|");
  const ids = useMemo(() => (idKey ? idKey.split("|") : []), [idKey]);
  const metrics = useMetrics(ids);

  const value = useMemo<Ctx>(() => ({ rows, metrics, error, loading, refresh, lastAt, role }), [rows, metrics, error, loading, refresh, lastAt, role]);

  return <ServersContext.Provider value={value}>{children}</ServersContext.Provider>;
}

export function useServers(): Ctx {
  const ctx = useContext(ServersContext);
  if (!ctx) throw new Error("useServers harus dipakai di dalam <ServersProvider>");
  return ctx;
}
