"use client";

// Dashboard: ringkasan server Wings (state langsung dari daemon) + pintasan ke /wings.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/shell/Icon";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorBanner, SkeletonLines } from "@/components/ui/States";

type Row = {
  uuid: string;
  name: string;
  egg: string;
  image: string;
  memory_mb: number;
  allocation: string;
  state: string | null;
  install_status: string | null;
};

const chipFor = (state: string | null) =>
  state === "running"
    ? "chip chipok"
    : state === "starting" || state === "installing"
      ? "chip chipp"
      : state === "crashed"
        ? "chip chipbad"
        : "chip";

export default function DashboardPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/wings/servers");
      const j = (await res.json().catch(() => ({}))) as Row[] | { error?: string };
      if (Array.isArray(j)) setRows(j);
      else setError(j.error ?? `HTTP ${res.status}`);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 10000);
    return () => clearInterval(id);
  }, [load]);

  const running = rows?.filter((r) => r.state === "running").length ?? 0;

  if (error && rows === null) {
    return (
      <>
        <div className="ph">
          <div>
            <h1>Dashboard</h1>
          </div>
        </div>
        <ErrorBanner message={error} onRetry={() => void load()} />
      </>
    );
  }

  return (
    <>
      <div className="ph">
        <div>
          <h1>Dashboard</h1>
          <p>
            {rows === null
              ? "memuat status server…"
              : `${running} dari ${rows.length} server sedang jalan`}
          </p>
        </div>
        <div className="act">
          <Link href="/servers" className="btn" style={{ textDecoration: "none" }}>
            <Icon name="agent" /> Buka Servers
          </Link>
        </div>
      </div>

      <Panel title="Server" sub={rows ? `${rows.length} server` : "memuat…"}>
        {rows === null ? (
          <SkeletonLines rows={4} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="Belum ada server"
            message="Owner membuat server dari egg di halaman Servers. Klien memesan paket di halaman Billing."
          />
        ) : (
          <div className="list">
            {rows.map((r) => (
              <div key={r.uuid} className="row">
                <span className={`dot ${r.state === "running" ? "doton" : "dot"}`} />
                <div className="nm">
                  <b>{r.name}</b>
                  <span>
                    {r.egg} · {r.memory_mb} MB · {r.allocation}
                    {r.install_status ? ` · ${r.install_status}` : ""}
                  </span>
                </div>
                <span className={chipFor(r.state)}>{r.state ?? "tak diketahui"}</span>
                <div className="btns">
                  <Link href="/servers" style={{ textDecoration: "none" }}>
                    <Icon name="mods" /> Konsol
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </>
  );
}
