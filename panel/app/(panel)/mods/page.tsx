"use client";

// Mods / Plugins lintas server: pilih server tujuan, lalu cari & pasang.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorBanner, SkeletonLines } from "@/components/ui/States";
import { ModsPanel } from "@/components/wings/ModsPanel";

type Row = { uuid: string; name: string; egg: string; state: string | null };

export default function ModsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/wings/servers");
      const j = (await res.json().catch(() => ({}))) as Row[] | { error?: string };
      if (!Array.isArray(j)) throw new Error((j as { error?: string }).error ?? `HTTP ${res.status}`);
      setRows(j);
      setSelected((prev) => prev || j[0]?.uuid || "");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  

  // ponytail: Bedrock dikenali dari nama egg. Kalau suatu saat egg Bedrock lain
  // masuk (PocketMine/Nukkit), ganti deteksi ini dengan flag di /api/wings/servers.
  const javaRows = (rows ?? []).filter((r) => !/bedrock/i.test(r.egg));
  const row = javaRows.find((r) => r.uuid === selected) ?? javaRows[0] ?? null;

  return (
    <>
      <div className="ph">
        <div>
          <h1>Mods / Plugins</h1>
          <p>Pencarian Modrinth difilter loader dan versi MC server tujuan.</p>
        </div>
        <div className="act">
          <Link className="btn" href="/servers" style={{ textDecoration: "none" }}>
            Semua server
          </Link>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      {rows === null ? (
        <SkeletonLines rows={4} />
      ) : (rows?.length ?? 0) === 0 ? (
        <Panel>
          <EmptyState title="Belum ada server" message="Buat server dulu di halaman Servers." />
        </Panel>
      ) : javaRows.length === 0 ? (
        // Katalog Modrinth hanya berisi jar Java. Server Bedrock saja = tak ada
        // yang bisa dicari, jadi jangan tampilkan dropdown + katalog kosong.
        <Panel>
          <EmptyState
            title="Tidak ada server Java"
            message="Mod dan plugin hanya berlaku untuk server Java (Paper/Purpur/Fabric/Forge). Server Bedrock tidak memakai jar."
          />
        </Panel>
      ) : (
        <>
          <Panel title="Server tujuan">
            <div className="pad">
              <select value={row.uuid} onChange={(e) => setSelected(e.target.value)} style={{ maxWidth: 340 }}>
                {javaRows.map((r) => (
                  <option key={r.uuid} value={r.uuid}>
                    {r.name} — {r.egg}
                  </option>
                ))}
              </select>
              <p className="hint" style={{ margin: "10px 0 0" }}>
                {row.name} · {row.egg} · {row.state ?? "state tak diketahui"}
              </p>
            </div>
          </Panel>

          <Panel title="Katalog Modrinth">
            <ModsPanel uuid={row.uuid} kind={null} />
          </Panel>
        </>
      )}
    </>
  );
}
