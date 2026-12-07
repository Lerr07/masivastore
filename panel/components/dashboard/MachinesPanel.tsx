"use client";

// Panel "Node": satu baris per mesin (base agent :8090) + server yang berjalan
// di sana. Data = GET /api/hosts (NodeView), bukan daftar server, supaya node
// tanpa server tetap terlihat.

import { useFetch } from "@/hooks/useFetch";
import { Panel } from "@/components/ui/Panel";
import Link from "next/link";
import type { NodeView } from "@/lib/types";

export function MachinesPanel() {
  const { data, loading, error } = useFetch<{ hosts?: NodeView[] }>("/api/hosts");

  return (
    <Panel title="Node">
      <ul className="tasks">
        {loading ? (
          <li>
            <span className="box" />
            <span className="nm">
              <div className="skel" style={{ width: "45%" }} />
              <div className="skel" style={{ width: "70%", marginTop: 6 }} />
            </span>
          </li>
        ) : null}
        {error ? (
          <li>
            <span className="box">×</span>
            <span className="nm">{error}</span>
          </li>
        ) : null}
        {(data?.hosts ?? []).length === 0 && !loading && !error ? (
          <li>
            <span className="box" />
            <span className="nm">belum ada node — tambahkan lewat “Tambah agent”</span>
          </li>
        ) : null}
        {(data?.hosts ?? []).map((n) => (
          <li key={n.host}>
            <span className={n.agentUp ? "box ok" : "box"} aria-hidden="true">
              {n.agentUp ? "✓" : "×"}
            </span>
            <span className="nm">
              {n.host}
              <br />
              <span className="tm">
                {n.servers.length === 0
                  ? "agent siap · belum ada server"
                  : `${n.servers.length} server · ${n.servers
                      .map((s) => `${s.name}:${s.port}`)
                      .join(", ")}`}
              </span>
            </span>
            <span className="tm">{n.agentUp ? "agent hidup" : "tak terjangkau"}</span>
            {n.servers.length === 0 ? (
              <Link className="btn ghost" href="/new" style={{ textDecoration: "none" }}>
                Buat server
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
