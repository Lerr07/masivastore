"use client";

// Halaman Node: kondisi mesin + Wings, domain dasar node, dan daftar
// alamat pemain per server (host:port + hostname + record SRV).

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { useToast } from "@/components/providers/ToastProvider";

type Alloc = {
  uuid: string;
  name: string;
  ip: string;
  port: number;
  extra_ports: number[];
  label: string | null;
  hostname: string | null;
  srv: string | null;
};

type Sys = {
  configured: boolean;
  node_uuid: string | null;
  token_id_masked: string | null;
  domain: string;
  dns: { domain: string; addresses: string[]; error: string | null } | null;
  wings_error: string | null;
  host: { hostname: string; platform: string; arch: string; cpu_count: number; uptime_s: number };
  memory: { total: number; free: number };
  disk: { total: number; free: number } | null;
  counts: { servers: number; eggs: number };
  allocations: Alloc[];
};

function gb(n: number): string {
  return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

function uptime(s: number): string {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  return d > 0 ? `${d}h ${h}j` : `${h} jam`;
}

export default function NodePage() {
  const { show } = useToast();
  const [sys, setSys] = useState<Sys | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [domain, setDomain] = useState("");
  const [saving, setSaving] = useState(false);
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    // Halaman node = wewenang admin. Klien tidak melihat apa pun di sini.
    void fetch("/api/me")
      .then((r) => r.json())
      .then((j: { user?: { role?: string } }) => setAllowed(j.user?.role === "owner"))
      .catch(() => setAllowed(false));
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/wings/system");
      const j = (await res.json().catch(() => ({}))) as Sys & { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setSys(j);
      setDomain(j.domain ?? "");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveDomain = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/wings/system", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show("Domain dasar disimpan");
      await load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setSaving(false);
    }
  };

  if (allowed === false) {
    return (
      <p className="pad mut">
        Halaman Node hanya untuk admin. Server Anda ada di <Link href="/servers">Servers</Link>.
      </p>
    );
  }
  if (!sys && !error) return <p className="pad mut">memuat…</p>;

  return (
    <>
      <div className="ph">
        <div>
          <h1>Node</h1>
          <p>Satu mesin menjalankan Wings + Docker. Domain dasar di sini dipakai semua server.</p>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      {sys ? (
        <>
          <div className="grid">
            <div className="card">
              <div className="k">RAM mesin</div>
              <div className="v">{gb(sys.memory.total - sys.memory.free)}</div>
              <div className="s">dari {gb(sys.memory.total)}</div>
              <div className="meter">
                <i style={{ width: `${Math.min(100, ((sys.memory.total - sys.memory.free) / sys.memory.total) * 100)}%` }} />
              </div>
            </div>
            <div className="card">
              <div className="k">Disk volume</div>
              <div className="v">{sys.disk ? gb(sys.disk.total - sys.disk.free) : "—"}</div>
              <div className="s">{sys.disk ? `dari ${gb(sys.disk.total)}` : ""}</div>
              <div className="meter">
                <i style={{ width: sys.disk ? `${Math.min(100, ((sys.disk.total - sys.disk.free) / sys.disk.total) * 100)}%` : "0%" }} />
              </div>
            </div>
            <div className="card">
              <div className="k">Server / Egg</div>
              <div className="v">
                {sys.counts.servers} / {sys.counts.eggs}
              </div>
              <div className="s">di panel ini</div>
            </div>
            <div className="card">
              <div className="k">Uptime mesin</div>
              <div className="v">{uptime(sys.host.uptime_s)}</div>
              <div className="s">
                {sys.host.hostname} · {sys.host.cpu_count} CPU
              </div>
            </div>
          </div>

          <Panel title="Domain dasar node">
            <div className="pad">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveDomain();
                }}
              >
                <div className="node-form">
                  <input
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="play.masivastore.my.id"
                    aria-label="Domain dasar node"
                  />
                  <button type="submit" className="p" disabled={saving}>
                    {saving ? "menyimpan…" : "Simpan"}
                  </button>
                </div>
              </form>
              <p className="hint" style={{ margin: "10px 0 0" }}>
                Hostname server = <span className="mono">&lt;subdomain&gt;.domain-ini</span> (diatur per server di tab Startup).
                Domain ini harus punya <b>A record</b> ke IP node, dan tiap server yang mau dipanggil tanpa port butuh{" "}
                <b>record SRV</b> di bawah.
              </p>
              {sys.dns ? (
                <p className="hint" style={{ margin: "8px 0 0" }}>
                  {sys.dns.error
                    ? `DNS ${sys.dns.domain}: belum ter-resolve (${sys.dns.error}) — pasang A record dulu.`
                    : `DNS ${sys.dns.domain} → ${sys.dns.addresses.join(", ")}`}
                </p>
              ) : null}
            </div>
          </Panel>

          <Panel title="Alamat pemain per server">
            <div className="list">
              {sys.allocations.length === 0 ? <p className="pad mut">belum ada server</p> : null}
              {sys.allocations.map((a) => (
                <div key={a.uuid} className="row">
                  <div className="nm">
                    <Link href={`/servers/${a.uuid}`} style={{ color: "inherit", textDecoration: "none" }}>
                      <b>{a.name}</b>
                    </Link>
                    <span>
                      {a.hostname ? (
                        <>
                          <span className="mono">{a.hostname}</span> · {a.ip}:{a.port}
                        </>
                      ) : (
                        <>
                          <span className="mono">
                            {a.ip}:{a.port}
                          </span>
                          {" "}· belum ada subdomain
                        </>
                      )}
                    </span>
                    {a.srv ? (
                      <span className="mono" style={{ fontSize: 11.5 }}>
                        SRV: {a.srv}
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
            <p className="pad mut" style={{ fontSize: 12 }}>
              Pemain cukup mengetik hostname — port diambil dari record SRV. Tanpa SRV, pemain menulis hostname:port.
            </p>
          </Panel>

          <Panel title="Koneksi Wings">
            <div className="pad kv">
              <span className="k">Status</span>
              <span>{sys.wings_error ?? (sys.configured ? "terhubung" : "belum dikonfigurasi")}</span>
              <span className="k">Node UUID</span>
              <span className="mono">{sys.node_uuid ?? "—"}</span>
              <span className="k">Token ID</span>
              <span className="mono">{sys.token_id_masked ?? "—"}</span>
            </div>
          </Panel>
        </>
      ) : null}
    </>
  );
}
