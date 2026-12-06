"use client";

// Mods / Plugins: pencarian Modrinth untuk server terpilih.
// Isinya komponen yang sama dengan tab Mods di halaman detail — satu implementasi.

import { useState } from "react";
import Link from "next/link";
import { useServers } from "@/components/providers/ServersProvider";
import { ModsPanel } from "@/components/mods/ModsPanel";
import { Panel } from "@/components/ui/Panel";
import { ServerSelect } from "@/components/ui/ServerSelect";
import { EmptyState, ErrorBanner } from "@/components/ui/States";

export default function ModsPage() {
  const { rows, loading, error, refresh } = useServers();
  const [selected, setSelected] = useState("");

  // Default ke agent yang benar-benar merespons — pencarian butuh agent hidup.
  const row = rows.find((r) => r.id === selected) ?? rows.find((r) => r.status) ?? rows[0];

  return (
    <>
      <div className="ph">
        <div>
          <h1>Mods / Plugins</h1>
          <p>Pencarian difilter loader dan versi server terpilih.</p>
        </div>
        <div className="act">
          <Link className="btn" href="/servers">
            Semua server
          </Link>
        </div>
      </div>

      {error ? <ErrorBanner message={`Status server gagal dimuat: ${error}`} onRetry={refresh} /> : null}

      {!row ? (
        <Panel>
          <EmptyState
            title={loading ? "memuat…" : "Belum ada server"}
            message="Tambahkan agent lebih dulu — pencarian mod butuh tahu loader dan versi server tujuan."
          />
        </Panel>
      ) : (
        <>
          <Panel title="Server tujuan">
            <div className="pad">
              <ServerSelect rows={rows} value={row.id} onChange={setSelected} label="Cari mod untuk" />
              <p className="hint" style={{ margin: "10px 0 0" }}>
                {row.status
                  ? `${row.name} · ${row.status.loader ?? "?"} ${row.status.mc_version ?? ""}`
                  : `${row.name} tidak terjangkau — pencarian akan gagal sampai agent-nya hidup.`}
              </p>
            </div>
          </Panel>

          <ModsPanel row={row} />
        </>
      )}
    </>
  );
}
