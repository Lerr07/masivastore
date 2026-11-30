"use client";

// Fetch sekali + reload manual. Untuk data yang tidak perlu dipoll terus-menerus
// (daftar backup, resources, daftar versi) — beda dengan usePolling yang berdenyut.

import { useCallback, useEffect, useState } from "react";
import { jget } from "@/lib/api";

export function useFetch<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!url) return;
    let alive = true;
    setLoading(true);

    jget<T>(url)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      })
      .catch((e: unknown) => {
        if (alive) setError((e as Error).message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [url, nonce]);

  return { data, error, loading, reload };
}
