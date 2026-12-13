"use client";

// Detail satu node Wings: tab Alokasi port | Resource | Uji koneksi | config.yml.
// Semua setelan yang mengubah mesin (domain dasar, host publik, kolam port)
// tinggal di sini, bukan di halaman daftar — satu mesin satu blok.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner, SkeletonLines } from "@/components/ui/States";
import { useToast } from "@/components/providers/ToastProvider";

type PoolPort = {
  id: number;
  node_id: number;
  port: number;
  public_port: number | null;
  note: string | null;
  server_uuid: string | null;
};

type Alloc = {
  uuid: string;
  name: string;
  ip: string;
  port: number;
  public_port: number | null;
  hostname: string | null;
  connect: string;
  srv: string | null;
};

type Sys = {
  node: {
    id: number;
    name: string;
    fqdn: string;
    scheme: string;
    daemon_port: number;
    sftp_port: number;
    behind_proxy: boolean;
    memory_mb: number;
    disk_mb: number;
    ssh_port: number | null;
  };
  usage: { memory_mb: number; disk_mb: number; servers: number; suspended: number };
  is_local: boolean;
  configured: boolean;
  node_uuid: string | null;
  token_id_masked: string | null;
  domain: string;
  public_host: string;
  ports: PoolPort[];
  dns: { domain: string; addresses: string[]; error: string | null } | null;
  wings_error: string | null;
  wings: { version?: string; architecture?: string; cpu_count?: number; kernel_version?: string; os?: string } | null;
  host: { hostname: string; platform: string; arch: string; cpu_count: number; uptime_s: number };
  memory: { total: number; free: number };
  disk: { total: number; free: number } | null;
  counts: { servers: number; eggs: number };
  allocations: Alloc[];
};

const TABS = ["Alokasi port", "Resource", "Uji koneksi", "config.yml"] as const;
type Tab = (typeof TABS)[number];

function gb(n: number): string {
  return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
}
function mb(n: number): string {
  return n >= 1024 ? `${(n / 1024).toFixed(n % 1024 ? 1 : 0)} GB` : `${n} MB`;
}
function uptime(s: number): string {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  return d > 0 ? `${d}h ${h}j` : `${h} jam`;
}
function Meter({ used, total }: { used: number; total: number }) {
  if (!total) return null;
  const pct = Math.min(100, Math.round((used / total) * 100));
  const cls = pct >= 90 ? "meter bad" : pct >= 75 ? "meter warn" : "meter";
  return (
    <span className={cls} style={{ marginTop: 6 }}>
      <i style={{ width: `${pct}%` }} />
    </span>
  );
}

export function NodeDetail({ id }: { id: number }) {
  const { show } = useToast();
  const [sys, setSys] = useState<Sys | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("Alokasi port");
  const [domain, setDomain] = useState("");
  const [publicHost, setPublicHost] = useState("");
  const [capMem, setCapMem] = useState("");
  const [capDisk, setCapDisk] = useState("");
  const [sshPort, setSshPort] = useState("");
  const [newPort, setNewPort] = useState("");
  const [newPublic, setNewPublic] = useState("");
  const [newNote, setNewNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [yaml, setYaml] = useState<string | null>(null);
  const [probe, setProbe] = useState<{ ok: boolean; info?: unknown; error?: string; ms?: number } | null>(null);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/wings/system?node=${id}`);
      const j = (await res.json().catch(() => ({}))) as Sys & { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setSys(j);
      setDomain(j.domain ?? "");
      setPublicHost(j.public_host ?? "");
      setCapMem(j.node.memory_mb ? String(j.node.memory_mb) : "");
      setCapDisk(j.node.disk_mb ? String(j.node.disk_mb) : "");
      setSshPort(j.node.ssh_port ? String(j.node.ssh_port) : "");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveNode = async () => {
    setSaving(true);
    try {
      // Dua route: domain/host lewat /system, kapasitas lewat /nodes (PATCH).
      const r1 = await fetch("/api/wings/system", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ node: id, domain, public_host: publicHost }),
      });
      const j1 = (await r1.json().catch(() => ({}))) as { error?: string };
      if (!r1.ok) throw new Error(j1.error ?? `HTTP ${r1.status}`);
      const r2 = await fetch("/api/wings/nodes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          memory_mb: Number(capMem) || 0,
          disk_mb: Number(capDisk) || 0,
          ssh_port: sshPort ? Number(sshPort) : null,
        }),
      });
      const j2 = (await r2.json().catch(() => ({}))) as { error?: string; sync?: string | null; mount?: string | null };
      if (!r2.ok) throw new Error(j2.error ?? `HTTP ${r2.status}`);
      show(j2.sync || j2.mount ? `Setelan node disimpan — ${j2.sync ?? ""} ${j2.mount ?? ""}`.trim() : "Setelan node disimpan");
      await load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setSaving(false);
    }
  };

  const addPort = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/wings/nodes?op=ports&id=${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          port: newPort ? Number(newPort) : undefined,
          public_port: newPublic ? Number(newPublic) : null,
          note: newNote.trim() || null,
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; port?: PoolPort };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setNewPort("");
      setNewPublic("");
      setNewNote("");
      show(`alokasi port ${j.port?.port} ditambahkan`);
      await load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const savePublicPort = async (row: PoolPort, value: string) => {
    try {
      const res = await fetch(`/api/wings/nodes?op=ports&id=${id}&port_id=${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ public_port: value ? Number(value) : null }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show(`port ${row.port}: port publik diperbarui`);
      await load();
    } catch (e) {
      show((e as Error).message, "err");
    }
  };

  const removePort = async (row: PoolPort) => {
    if (!confirm(`Hapus alokasi port ${row.port}?`)) return;
    try {
      const res = await fetch(`/api/wings/nodes?op=ports&id=${id}&port_id=${row.id}`, { method: "DELETE" });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show(`port ${row.port} dihapus`);
      await load();
    } catch (e) {
      show((e as Error).message, "err");
    }
  };

  const testNode = async () => {
    setTesting(true);
    setProbe(null);
    const t0 = performance.now();
    try {
      const res = await fetch(`/api/wings/nodes?op=test&id=${id}`);
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; info?: unknown; error?: string };
      setProbe({ ok: Boolean(j.ok), info: j.info, error: j.error, ms: Math.round(performance.now() - t0) });
      show(j.ok ? "Wings merespons — node terhubung" : `Gagal: ${j.error ?? "tidak ada respons"}`, j.ok ? "ok" : "err");
    } catch (e) {
      setProbe({ ok: false, error: (e as Error).message, ms: Math.round(performance.now() - t0) });
      show((e as Error).message, "err");
    } finally {
      setTesting(false);
    }
  };

  const showYaml = async () => {
    const res = await fetch(`/api/wings/nodes?op=config&id=${id}`);
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      show(j.error ?? `HTTP ${res.status}`, "err");
      return;
    }
    setYaml(await res.text());
  };

  if (error) return <ErrorBanner message={error} onRetry={() => void load()} />;
  if (!sys) return <SkeletonLines rows={5} />;

  const n = sys.node;
  const freePorts = sys.ports.filter((p) => !p.server_uuid).length;

  return (
    <>
      <div className="ph">
        <div>
          <p className="mut" style={{ margin: 0 }}>
            <Link href="/node">Node</Link> / {n.name}
          </p>
          <h1>{n.name}</h1>
          <p>
            <span className="mono">
              {n.scheme}://{n.fqdn}:{n.daemon_port}
            </span>
            {n.behind_proxy ? " · di balik proxy panel" : ""} · sftp{" "}
            <span className="mono">:{n.sftp_port}</span> · {sys.usage.servers} server
          </p>
        </div>
      </div>

      <div className="tabs" role="tablist" style={{ marginBottom: 12 }}>
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? "on" : ""}
            onClick={() => setTab(t)}
          >
            {t === "Alokasi port" ? `Alokasi port (${sys.ports.length})` : t}
          </button>
        ))}
      </div>

      {tab === "Alokasi port" ? (
        <>
          <Panel
            title="Kolam port node"
            sub={`${sys.ports.length} alokasi · ${freePorts} bebas`}
          >
            <div className="pad">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void addPort();
                }}
                style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}
              >
                <label>
                  <span className="hint">Port internal (Wings bind)</span>
                  <input
                    value={newPort}
                    onChange={(e) => setNewPort(e.target.value.replace(/\D/g, ""))}
                    placeholder="otomatis"
                    style={{ width: 140 }}
                    aria-label="Port internal baru"
                  />
                </label>
                <label>
                  <span className="hint">Port publik (yang diketik pemain)</span>
                  <input
                    value={newPublic}
                    onChange={(e) => setNewPublic(e.target.value.replace(/\D/g, ""))}
                    placeholder="sama"
                    style={{ width: 150 }}
                    aria-label="Port publik alokasi baru"
                  />
                </label>
                <label>
                  <span className="hint">Catatan</span>
                  <input
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder="mis. vpsmurah 30004→22710"
                    style={{ width: 190 }}
                  />
                </label>
                <button type="submit" className="p" disabled={busy}>
                  {busy ? "menambah…" : "Tambah port"}
                </button>
              </form>
              <p className="hint" style={{ margin: "10px 0 0" }}>
                Satu baris = satu alokasi. Server baru mengambil baris bebas pertama (urut port) lalu memakai port
                publiknya; Wings selalu bind ke port <b>internal</b> — NAT/forwarder di luar panel yang memetakan angka
                publik ke angka itu.
              </p>

              {sys.ports.length === 0 ? (
                <p className="mut" style={{ margin: "12px 0 0" }}>
                  belum ada alokasi — server tidak bisa dibuat di node ini sebelum kolam diisi
                </p>
              ) : (
                <div className="list" style={{ marginTop: 12 }}>
                  {sys.ports.map((p) => (
                    <div key={p.id} className="row">
                      <div className="nm">
                        <b>
                          <span className="mono">{p.port}</span>
                          {p.public_port ? (
                            <>
                              {" → "}
                              <span className="mono">{p.public_port}</span>
                            </>
                          ) : (
                            " · tanpa port publik"
                          )}
                        </b>
                        <span>
                          {p.server_uuid ? "dipakai server" : "bebas"}
                          {p.note ? ` · ${p.note}` : ""}
                          {p.server_uuid ? (
                            <>
                              {" · "}
                              <Link href={`/servers/${p.server_uuid}`} style={{ color: "inherit" }}>
                                buka server
                              </Link>
                            </>
                          ) : null}
                        </span>
                      </div>
                      <div className="acts" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <input
                          defaultValue={p.public_port ? String(p.public_port) : ""}
                          placeholder="port publik"
                          aria-label={`Port publik untuk ${p.port}`}
                          style={{ width: 120 }}
                          onBlur={(e) => {
                            const v = e.currentTarget.value.replace(/\D/g, "");
                            if (v !== String(p.public_port ?? "")) void savePublicPort(p, v);
                          }}
                        />
                        <button className="s" onClick={() => void removePort(p)} disabled={Boolean(p.server_uuid)}>
                          hapus
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Panel>

          <Panel title="Server di node ini" sub={`${sys.allocations.length} server`}>
            <div className="pad">
              {sys.allocations.length === 0 ? (
                <p className="mut">belum ada server di node ini</p>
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
                          {" · "}bind <span className="mono">{a.port}</span>
                          {a.public_port && a.public_port !== a.port ? (
                            <>
                              {" · publik "}
                              <span className="mono">{a.public_port}</span>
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
            </div>
          </Panel>
        </>
      ) : null}

      {tab === "Resource" ? (
        <>
          <Panel title="Kapasitas node" sub={sys.is_local ? "mesin panel sendiri" : "mesin Wings terpisah"}>
            <div className="pad">
              <div className="grid">
                <div className="card">
                  <div className="k">RAM terpakai</div>
                  <div className="v">{sys.usage.memory_mb ? mb(sys.usage.memory_mb) : "—"}</div>
                  <div className="s">dari {n.memory_mb ? mb(n.memory_mb) : "belum diatur"}</div>
                  <Meter used={sys.usage.memory_mb} total={n.memory_mb} />
                </div>
                <div className="card">
                  <div className="k">Disk terpakai</div>
                  <div className="v">{sys.usage.disk_mb ? mb(sys.usage.disk_mb) : "—"}</div>
                  <div className="s">dari {n.disk_mb ? mb(n.disk_mb) : "belum diatur"}</div>
                  <Meter used={sys.usage.disk_mb} total={n.disk_mb} />
                </div>
                <div className="card">
                  <div className="k">Server</div>
                  <div className="v">{sys.usage.servers}</div>
                  <div className="s">{sys.usage.suspended ? `${sys.usage.suspended} ditangguhkan` : "semua aktif"}</div>
                </div>
                <div className="card">
                  <div className="k">Alokasi port</div>
                  <div className="v">
                    {sys.ports.length - freePorts}/{sys.ports.length}
                  </div>
                  <div className="s">{freePorts} masih bebas</div>
                </div>
              </div>
              {sys.is_local ? (
                <p className="hint" style={{ margin: "10px 0 0" }}>
                  Mesin: RAM {gb(sys.memory.total - sys.memory.free)} / {gb(sys.memory.total)}
                  {sys.disk ? ` · disk volume ${gb(sys.disk.total - sys.disk.free)} / ${gb(sys.disk.total)}` : ""} · uptime{" "}
                  {uptime(sys.host.uptime_s)} · {sys.host.cpu_count} CPU · {sys.host.arch}
                </p>
              ) : (
                <p className="hint" style={{ margin: "10px 0 0" }}>
                  Wings {sys.wings?.version ?? "—"} · {sys.wings?.architecture ?? "—"} · {sys.wings?.cpu_count ?? "—"} CPU ·{" "}
                  kernel <span className="mono">{sys.wings?.kernel_version ?? "—"}</span>
                  {" · "}RAM/disk mesin tidak dibuka Wings API, jadi angka di atas = jumlah jatah server.
                </p>
              )}
            </div>
          </Panel>

          <Panel title="Setelan node">
            <div className="pad">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveNode();
                }}
                style={{ display: "grid", gap: 12, maxWidth: 560 }}
              >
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
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                  <label>
                    <span className="hint">RAM mesin (MB)</span>
                    <input
                      value={capMem}
                      onChange={(e) => setCapMem(e.target.value.replace(/\D/g, ""))}
                      placeholder="5120"
                      style={{ width: 130 }}
                      aria-label="Kapasitas RAM node"
                    />
                  </label>
                  <label>
                    <span className="hint">Disk mesin (MB)</span>
                    <input
                      value={capDisk}
                      onChange={(e) => setCapDisk(e.target.value.replace(/\D/g, ""))}
                      placeholder="8192"
                      style={{ width: 130 }}
                      aria-label="Kapasitas disk node"
                    />
                  </label>
                  <label>
                    <span className="hint">Port SSH (sshfs volume)</span>
                    <input
                      value={sshPort}
                      onChange={(e) => setSshPort(e.target.value.replace(/\D/g, ""))}
                      placeholder="2024"
                      style={{ width: 130 }}
                      aria-label="Port SSH node"
                    />
                  </label>
                </div>
                <div>
                  <button type="submit" className="p" disabled={saving}>
                    {saving ? "menyimpan…" : "Simpan"}
                  </button>
                </div>
              </form>
              <p className="hint" style={{ margin: "10px 0 0" }}>
                <b>Port SSH</b> = port sshd mesin node yang dijangkau panel (mis. 2024 lewat tunnel
                SSH). Dipakai untuk me-mount volume node itu, jadi File manager &amp; Backup bekerja
                lintas mesin. Kosongkan kalau volume node tak dijangkau.
              </p>
              <p className="hint" style={{ margin: "8px 0 0" }}>
                Host publik dipakai untuk alamat tanpa subdomain (<span className="mono">host:port</span>) — isi IP VPS
                kalau node di balik NAT. Hostname server = <span className="mono">&lt;subdomain&gt;.domain-ini</span>{" "}
                (subdomain otomatis dari nama server).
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
        </>
      ) : null}

      {tab === "Uji koneksi" ? (
        <Panel title="Status koneksi" sub={n.behind_proxy ? "di balik proxy panel" : `${n.scheme}://${n.fqdn}:${n.daemon_port}`}>
          <div className="pad">
            <dl className="kv">
              <dt>Panel → Wings</dt>
              <dd className="mono">
                {n.scheme}://{n.fqdn}:{n.daemon_port}
                {n.behind_proxy ? " (lewat /wings-node di nginx)" : ""}
              </dd>
              <dt>Wings → panel</dt>
              <dd className="mono">GET /api/remote/servers (token {sys.token_id_masked ?? "—"})</dd>
              <dt>Node UUID</dt>
              <dd className="mono">{sys.node_uuid ?? "—"}</dd>
              <dt>Token</dt>
              <dd>{sys.configured ? "ada" : "kosong — simpan ulang node untuk membuat"}</dd>
              <dt>Respons terakhir</dt>
              <dd>
                {sys.wings_error ? (
                  <span style={{ color: "var(--bad)" }}>{sys.wings_error}</span>
                ) : (
                  <span style={{ color: "var(--ok, inherit)" }}>ok · Wings aktif</span>
                )}
              </dd>
            </dl>
            <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
              <button className="p" onClick={() => void testNode()} disabled={testing}>
                {testing ? "menguji…" : "Uji sekarang"}
              </button>
              <button className="s" onClick={() => void load()} disabled={testing}>
                muat ulang status
              </button>
            </div>
            {probe ? (
              <div style={{ marginTop: 14 }}>
                <p className="hint" style={{ margin: "0 0 6px" }}>
                  {probe.ok ? `Berhasil dalam ${probe.ms} ms` : `Gagal dalam ${probe.ms} ms — ${probe.error}`}
                </p>
                {probe.info ? (
                  <textarea
                    readOnly
                    className="mono"
                    rows={6}
                    style={{ width: "100%", fontSize: 12 }}
                    value={JSON.stringify(probe.info, null, 2)}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </Panel>
      ) : null}

      {tab === "config.yml" ? (
        <Panel title="config.yml" sub="/etc/pterodactyl/config.yml di mesin node">
          <div className="pad">
            {yaml ? (
              <>
                <p className="hint" style={{ margin: "0 0 6px" }}>
                  Tempel ke <span className="mono">/etc/pterodactyl/config.yml</span> di mesin itu, lalu{" "}
                  <span className="mono">systemctl enable --now wings</span>. File berisi token node — jangan ditempel ke
                  chat atau repo.
                </p>
                <textarea
                  readOnly
                  value={yaml}
                  rows={Math.min(34, yaml.split("\n").length + 1)}
                  className="mono"
                  style={{ width: "100%", fontSize: 12 }}
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button className="s" style={{ marginTop: 8 }} onClick={() => setYaml(null)}>
                  sembunyikan
                </button>
              </>
            ) : (
              <>
                <p className="hint" style={{ margin: 0 }}>
                  File ini mengikat Wings di mesin node ke panel: uuid node, token_id/token, alamat daemon, dan{" "}
                  <span className="mono">remote:</span> ke panel.
                </p>
                <button className="p" style={{ marginTop: 12 }} onClick={() => void showYaml()}>
                  Tampilkan config.yml
                </button>
              </>
            )}
          </div>
        </Panel>
      ) : null}
    </>
  );
}
