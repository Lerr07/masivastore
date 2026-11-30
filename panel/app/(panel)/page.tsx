"use client";

// Dashboard: susunan mengikuti DESIGN.md — header → strip → tabel → dua panel.
// Tidak ada state global: pencarian lokal, data server dari provider.

import { useState } from "react";
import Link from "next/link";
import { useServers } from "@/components/providers/ServersProvider";
import { MachinesPanel } from "@/components/dashboard/MachinesPanel";
import { RecentBackups } from "@/components/dashboard/RecentBackups";
import { ServerTable } from "@/components/dashboard/ServerTable";
import { SummaryStrip } from "@/components/dashboard/SummaryStrip";
import { Icon } from "@/components/shell/Icon";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { isOn } from "@/lib/format";

export default function DashboardPage() {
  const { rows, error, loading, refresh, role } = useServers();
  const [query, setQuery] = useState("");

  const q = query.trim().toLowerCase();
  const filtered = q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
  const alive = rows.filter((r) => isOn(r.status)).length;

  return (
    <>
      <div className="ph">
        <div>
          <h1>Dashboard</h1>
          <p>{loading ? "memuat status server…" : `${rows.length} server · ${alive} hidup`}</p>
        </div>
        <div className="act">
          <label className="search">
            <Icon name="search" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari server…"
              aria-label="Cari server"
            />
          </label>
        </div>
      </div>

      {error ? <ErrorBanner message={`Status server gagal dimuat: ${error}`} onRetry={refresh} /> : null}

      <SummaryStrip />

      <Panel
        title="Server"
        sub={q ? `${filtered.length} dari ${rows.length}` : undefined}
        right={
          role === "owner" ? (
            <Link className="btn p" href="/new">
              Buat server
            </Link>
          ) : null
        }
      >
        <ServerTable rows={filtered} />
      </Panel>

      {role === "owner" ? (
        <div className="cols">
          <RecentBackups />
          <MachinesPanel />
        </div>
      ) : (
        <RecentBackups />
      )}
    </>
  );
}
