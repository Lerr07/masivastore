"use client";

// Halaman detail server: header → dua kolom (tab + console | aksi + status + info).
// Semua data berasal dari provider yang sama dengan dashboard — tidak ada polling kedua.

import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useServers } from "@/components/providers/ServersProvider";
import { Panel } from "@/components/ui/Panel";
import { StatusPill } from "@/components/ui/StatusPill";
import { ErrorBanner } from "@/components/ui/States";
import { addrOf, isOn, isStarting } from "@/lib/format";
import { ActionBar } from "./ActionBar";
import { BackupsTab } from "./BackupsTab";
import { ConsolePanel } from "./ConsolePanel";
import { DetailTabs, isDetailTab, type DetailTabKey } from "./DetailTabs";
import { FilesTab } from "./FilesTab";
import { InfoPanel } from "./InfoPanel";
import { ModsTab } from "./ModsTab";
import { PlayersTab } from "./PlayersTab";
import { ResourceTab } from "./ResourceTab";
import { SchedulesTab } from "./SchedulesTab";
import { SettingsTab } from "./SettingsTab";
import { StatusPanel } from "./StatusPanel";
import { AccessTab } from "./AccessTab";
import { HelpTab } from "./HelpTab";
import { VersionTab } from "./VersionTab";

export function ServerDetail() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(String(params?.id ?? ""));

  const { rows, metrics, loading, error, refresh, role } = useServers();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const rawTab = searchParams.get("tab");
  const tab: DetailTabKey = isDetailTab(rawTab) && (rawTab !== "resource" || role === "owner") ? rawTab : "console";
  const setTab = (next: DetailTabKey) => router.replace(`${pathname}?tab=${next}`, { scroll: false });

  const row = rows.find((r) => r.id === id);

  if (!row) {
    return (
      <>
        <div className="ph">
          <div>
            <h1>{loading ? "memuat…" : "Server tidak ditemukan"}</h1>
            <p>{loading ? "menunggu status agent" : `id ${id} tidak ada di registry`}</p>
          </div>
          <div className="act">
            <Link className="btn" href="/servers">
              ← Semua server
            </Link>
          </div>
        </div>
        {!loading && error ? <ErrorBanner message={`Registry gagal dimuat: ${error}`} onRetry={refresh} /> : null}
      </>
    );
  }

  // Server yang masih dipasang: url/token agent belum ada, tab apa pun akan gagal.
  // Tampilkan satu panel progres; halaman penuh menyusul otomatis begitu selesai.
  if (row.installing) {
    const pct = Math.max(0, Math.min(100, row.installing.pct));
    const failed = /gagal/i.test(row.installing.phase);
    return (
      <>
        <div className="ph">
          <div>
            <h1>{row.name}</h1>
            <p>{failed ? "pemasangan gagal — saldo dikembalikan otomatis" : "server sedang dipasang…"}</p>
          </div>
          <div className="act">
            <span className={failed ? "st bad" : "st lag"}>
              <i aria-hidden="true" />
              {failed ? "gagal dipasang" : "installing"}
            </span>
            <Link className="btn" href="/servers">
              ← Semua server
            </Link>
          </div>
        </div>
        <Panel title={failed ? "Pemasangan gagal" : "Progres pemasangan"} sub={row.installing.phase}>
          <div className="pad">
            <span className="ram">
              <span className="meter">
                <i style={{ width: `${pct}%` }} />
              </span>
              <span>{pct}%</span>
            </span>
          </div>
        </Panel>
      </>
    );
  }

  const live = isOn(row.status);
  const log = Array.isArray(row.status?.log) ? (row.status.log as string[]) : [];

  return (
    <>
      <div className="ph">
        <div>
          <h1>{row.name}</h1>
          <p>
            {row.status?.loader ?? "?"} {row.status?.mc_version ?? ""} · {addrOf(row)} ·{" "}
            {isStarting(row.status) ? "starting" : live ? "running" : "stopped"}
          </p>
        </div>
        <div className="act">
          <StatusPill status={row.status} error={row.error} />
          <Link className="btn" href="/servers">
            ← Semua server
          </Link>
        </div>
      </div>

      {row.status?.online_mode === false && live ? (
        <div className="banner" role="status" style={{ marginBottom: 12 }}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3 2 21h20L12 3zM12 9v6M12 18h.01" />
          </svg>
          <div>
            <b>Mode offline.</b> Server menerima pemain tanpa verifikasi akun (online-mode=false). Siapa pun
            yang tahu alamatnya bisa masuk dengan nama apa saja.
          </div>
        </div>
      ) : null}

      {error ? <ErrorBanner message={`Status gagal dimuat: ${error}`} onRetry={refresh} /> : null}

      <div className="ptero">
        <div className="ptero-main">
          <DetailTabs active={tab} onChange={setTab} loader={row.status?.loader} role={role} />

          {tab === "console" ? (
            <ConsolePanel id={row.id} log={log} running={live} since={typeof row.status?.since === "string" ? row.status.since : undefined} />
          ) : tab === "players" ? (
            <PlayersTab row={row} running={live} />
          ) : tab === "backups" ? (
            <BackupsTab row={row} />
          ) : tab === "schedules" ? (
            <SchedulesTab row={row} />
          ) : tab === "resource" && role === "owner" ? (
            <ResourceTab row={row} onChanged={refresh} />
          ) : tab === "version" ? (
            <VersionTab row={row} onChanged={refresh} />
          ) : tab === "mods" ? (
            <ModsTab row={row} />
          ) : tab === "settings" ? (
            <SettingsTab row={row} onChanged={refresh} />
          ) : tab === "access" ? (
            <AccessTab row={row} />
          ) : tab === "help" ? (
            <HelpTab row={row} />
          ) : (
            <FilesTab row={row} />
          )}
        </div>

        <aside className="det-side">
          <ActionBar id={row.id} running={live} />
          <StatusPanel row={row} metrics={metrics[row.id]} live={live} />
          <InfoPanel row={row} live={live} />
        </aside>
      </div>
    </>
  );
}
