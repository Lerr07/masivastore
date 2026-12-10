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
  public_port: number | null;
  extra_ports: number[];
  label: string | null;
  hostname: string | null;
  connect: string;
  srv: string | null;
};

type Sys = {
  configured: boolean;
  node_uuid: string | null;
  token_id_masked: string | null;
  domain: string;
  public_host: string;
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
  const [publicHost, setPublicHost] = useState("");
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
      setPublicHost(j.public_host ?? "");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveNode = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/wings/system", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain, public_host: publicHost }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show("Pengaturan node disimpan");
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

          <Panel title="Domain & host publik node">
            <div className="pad">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveNode();
                }}
              >
                <div className="node-form" style={{ display: "grid", gap: 12, maxWidth: 520 }}>
                  <label>
                    <span className="hint">Host publik (yang diketik pemain)</span>
                    <input
                      value={publicHost}
                      onChange={(e) => setPublicHost(e.target.value)}
                      placeholder="173.212.202.60"
                      className="mono"
                      aria-label="Host publik node"
                    />
                  </label>
                  <label>
                    <span className="hint">Domain dasar (subdomain semua server menempel ke sini)</span>
                    <input
                      value={domain}
                      onChange={(e) => setDomain(e.target.value)}
                      placeholder="play.masivastore.my.id"
                      className="mono"
                      aria-label="Domain dasar node"
                    />
                  </label>
                  <div>
                    <button type="submit" className="p" disabled={saving}>
                      {saving ? "menyimpan…" : "Simpan"}
                    </button>
                  </div>
                </div>
              </form>
              <p className="hint" style={{ margin: "10px 0 0" }}>
                Host publik dipakai untuk alamat tanpa subdomain (<span className="mono">host:port</span>) — isi IP VPS
                kalau node di balik NAT. Hostname server = <span className="mono">&lt;subdomain&gt;.domain-ini</span>{" "}
                (subdomain diatur per server di tab Startup). Domain ini butuh <b>A record</b> ke host publik, dan tiap
                server yang mau dipanggil tanpa port butuh <b>record SRV</b>.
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

          <Panel
            title="Alokasi port & alamat"
            sub={`${sys.allocations.length} server`}
            right={
              <Link href="/servers" style={{ textDecoration: "none" }}>
                Kelola server
              </Link>
            }
          >
            {sys.allocations.length === 0 ? (
              <p className="pad mut">belum ada server</p>
            ) : (
              <div className="list">
                {sys.allocations.map((a) => (
                  <div key={a.uuid} className="row">
                    <div className="nm">
                      <b>
                        <Link href={`/servers/${a.uuid}`} style={{ color: "inherit", textDecoration: "none" }}>
                          {a.name}
                        </Link>
                      </b>
                      <span>
                        pemain: <span className="mono">{a.connect}</span>
                        {" · "}wings bind <span className="mono">{a.ip}:{a.port}</span>
                        {a.public_port && a.public_port !== a.port ? (
                          <>
                            {" · "}NAT <span className="mono">{a.public_port}→{a.port}</span>
                          </>
                        ) : null}
                        {a.srv ? (
                          <>
                            <br />
                            <span className="mono" style={{ fontSize: 11.5 }}>
                              {a.srv}
                            </span>
                          </>
                        ) : null}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="pad mut" style={{ fontSize: 12 }}>
              Port publik = yang dibuka router. Wings selalu bind ke port internal (alokasi). Tanpa NAT, biarkan port
              publik kosong. Pemain cukup mengetik hostname bila SRV terpasang; tanpa SRV tulis{" "}
              <span className="mono">hostname:port</span>.
            </p>
          </Panel>

          <Panel title="Menambah node baru">
            <div className="pad">
              <p className="hint" style={{ margin: "0 0 10px" }}>
                Panel ini satu node: Wings harus terpasang di mesin yang sama dengan panel (WINGS_URL default{" "}
                <span className="mono">http://127.0.0.1:8080</span>). Node kedua butuh kolom node per server di skema —
                belum ada. Untuk mesin lain, pasang Wings manual lalu arahkan panel ke situ.
              </p>
              <ol className="hint" style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8 }}>
                <li>
                  Di VPS: <span className="mono">bash &lt;(curl -sSL https://pterodactyl.io/wings.asc)</span> atau unduh
                  binary <span className="mono">wings</span> versi terbaru →{" "}
                  <span className="mono">/usr/local/bin/wings</span>.
                </li>
                <li>
                  Buat <span className="mono">/etc/pterodactyl/config.yml</span> dari tombol{" "}
                  <b>Auto-deploy</b> di panel Pterodactyl asli, atau tulis manual: <span className="mono">uuid</span>,{" "}
                  <span className="mono">token_id</span>, <span className="mono">token</span>, lalu{" "}
                  <span className="mono">api.port: 8080</span>.
                </li>
                <li>
                  <span className="mono">systemctl enable --now wings</span>; cek{" "}
                  <span className="mono">systemctl status wings</span>.
                </li>
                <li>
                  Tempel <span className="mono">uuid</span>, <span className="mono">token_id</span>,{" "}
                  <span className="mono">token</span> ke panel ini lewat{" "}
                  <span className="mono">POST /api/wings/node</span> (hanya owner) — setelah itu status di panel{" "}
                  <b>Koneksi Wings</b> jadi “terhubung”.
                </li>
                <li>
                  Buka port game di firewall/router, lalu daftarkan alokasinya per server di tab <b>Startup</b> server.
                </li>
              </ol>
              <p className="hint" style={{ margin: "10px 0 0" }}>
                Token node: <span className="mono">{sys.token_id_masked ?? "—"}</span> · UUID:{" "}
                <span className="mono">{sys.node_uuid ?? "—"}</span>
              </p>
            </div>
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
