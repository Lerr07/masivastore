"use client";

// Jalur 1 detik: hanya CPU / RAM / TPS / pemain.
// Dipisah dari /api/servers (5 detik) persis seperti DESIGN.md — endpoint panas
// tidak boleh menyentuh log atau systemctl.

import { useEffect, useState } from "react";
import type { Metrics } from "@/lib/types";

export function useMetrics(ids: string[]): Record<string, Metrics> {
  const [map, setMap] = useState<Record<string, Metrics>>({});
  const key = ids.join("|");

  useEffect(() => {
    const list = key ? key.split("|") : [];
    if (!list.length) return;

    let alive = true;
    let busy = false;

    const tick = async (force = false) => {
      if (busy) return;
      if (!force && document.hidden) return;
      busy = true;
      const got = await Promise.all(
        list.map(async (id) => {
          try {
            const res = await fetch(`/api/server/${encodeURIComponent(id)}/metrics`, { cache: "no-store" });
            if (!res.ok) return null;
            return [id, (await res.json()) as Metrics] as const;
          } catch {
            return null;
          }
        }),
      );
      busy = false;
      if (!alive) return;

      const ok = got.filter((g): g is readonly [string, Metrics] => g !== null);
      if (!ok.length) return;
      setMap((prev) => {
        const next = { ...prev };
        for (const [id, m] of ok) next[id] = m;
        return next;
      });
    };

    void tick(true);
    const timer = setInterval(() => void tick(), 1000);
    const onVisible = () => {
      if (!document.hidden) void tick(true);
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [key]);

  return map;
}
