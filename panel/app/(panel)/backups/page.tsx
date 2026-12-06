"use client";

// Backups: arsip per server. Panelnya sama dengan tab Backup di halaman detail.

import { useState } from "react";
import Link from "next/link";
import { useServers } from "@/components/providers/ServersProvider";
import { BackupsPanel } from "@/components/backups/BackupsPanel";
import { Panel } from "@/components/ui/Panel";
import { ServerSelect } from "@/components/ui/ServerSelect";
import { EmptyState, ErrorBanner } from "@/components/ui/States";

export default function BackupsPage() {
  const { rows, loading, error, refresh } = useServers();
  const [selected, setSelected] = useState("");

  const row = rows.find((r) => r.id === selected) ?? rows.find((r) => r.status) ?? rows[0];

  return (
    <>
      <div className="ph">
        <div>
          <h1>Backups</h1>
          <p>Arsip world per server. World disalin saat backup, jadi server boleh tetap hidup.</p>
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
            message="Tambahkan agent lebih dulu supaya panel ini punya folder backup untuk dibaca."
          />
        </Panel>
      ) : (
        <>
          <Panel title="Server">
            <div className="pad">
              <ServerSelect rows={rows} value={row.id} onChange={setSelected} label="Lihat arsip" />
            </div>
          </Panel>

          <BackupsPanel row={row} />
        </>
      )}
    </>
  );
}
