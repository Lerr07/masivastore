"use client";

// Halaman Node: daftar mesin Wings, tambah/ubah node, config.yml siap tempel,
// lalu domain dasar + host publik + alokasi port node yang dipilih.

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

type PoolPort = {
  id: number;
  node_id: number;
  port: number;
  public_port: number | null;
  note: string | null;
  server_uuid: string | null;
};

type Sys = {
  node: { id: number; name: string; fqdn: string; scheme: string; daemon_port: number };
  nodes: { id: number; name: string; fqdn: string }[];
  is_local: boolean;
  configured: boolean;
  node_uuid: string | null;
  token_id_masked: string | null;
  domain: string;
  public_host: string;
  ports: PoolPort[];
  dns: { domain: string; addresses: string[]; error: string | null } | null;
  wings_error: string | null;
  host: { hostname: string; platform: string; arch: string; cpu_count: number; uptime_s: number };
  memory: { total: number; free: number };
  disk: { total: number; free: number } | null;
  counts: { servers: number; eggs: number };
  allocations: Alloc[];
};

type NodeRow = {
  id: number;
  uuid: string;
  name: string;
  fqdn: string;
  scheme: string;
  daemon_port: number;
  sftp_port: number;
  behind_proxy: boolean;
  domain: string;
  public_host: string;
  token_id_masked: string | null;
  configured: boolean;
};

function gb(n: number): string {
  return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

function uptime(s: number): string {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  return d > 0 ? `${d}h ${h}j` : `${h} jam`;
}

const emptyNew = {
  name: "",
  fqdn: "",
  scheme: "http",
  daemon_port: "8080",
  sftp_port: "2022",
  domain: "",
  public_host: "",
};

export default function NodePage() {
  const { show } = useToast();
  const [sys, setSys] = useState<Sys | null>(null);
  const [nodes, setNodes] = useState<NodeRow[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [domain, setDomain] = useState("");
  const [publicHost, setPublicHost] = useState("");
  const [newPort, setNewPort] = useState("");
  const [newPublic, setNewPublic] = useState("");
  const [newNote, setNewNote] = useState("");
  const [busyPort, setBusyPort] = useState(false);
  const [saving, setSaving] = useState(false);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [form, setForm] = useState(emptyNew);
  const [creating, setCreating] = useState(false);
  const [yaml, setYaml] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    // Halaman node = wewenang admin. Klien tidak melihat apa pun di sini.
    void fetch("/api/me")
      .then((r) => r.json())
      .then((j: { user?: { role?: string } }) => setAllowed(j.user?.role === "owner"))
      .catch(() => setAllowed(false));
  }, []);

  const loadNodes = useCallback(async () => {
    const res = await fetch("/api/wings/nodes");
    const j = (await res.json().catch(() => null)) as NodeRow[] | { error?: string } | null;
    if (!res.ok || !Array.isArray(j)) throw new Error((j as { error?: string })?.error ?? `HTTP ${res.status}`);
    setNodes(j);
    return j;
  }, []);

  const load = useCallback(async (nodeId: number | null) => {
    setError(null);
    try {
      const res = await fetch(`/api/wings/system${nodeId ? `?node=${nodeId}` : ""}`);
      const j = (await res.json().catch(() => ({}))) as Sys & { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setSys(j);
      setSelected(j.node.id);
      setDomain(j.domain ?? "");
      setPublicHost(j.public_host ?? "");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (allowed !== true) return;
    void loadNodes()
      .then((ns) => load(ns[0]?.id ?? null))
      .catch((e) => setError((e as Error).message));
  }, [allowed, load, loadNodes]);

  const saveNode = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/wings/system", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ node: selected, domain, public_host: publicHost }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show("Pengaturan node disimpan");
      await load(selected);
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setSaving(false);
    }
  };

  const createNode = async () => {
    setCreating(true);
    try {
      const res = await fetch("/api/wings/nodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          fqdn: form.fqdn,
          scheme: form.scheme,
          daemon_port: Number(form.daemon_port) || 8080,
          sftp_port: Number(form.sftp_port) || 2022,
          domain: form.domain,
          public_host: form.public_host,
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; node?: NodeRow };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setForm(emptyNew);
      await loadNodes();
      if (j.node) await load(j.node.id);
      show("Node ditambahkan — buka config.yml node itu dan tempel di mesin barunya");
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setCreating(false);
    }
  };

  const removeNode = async (id: number) => {
    if (!confirm("Hapus node ini dari panel? Wings di mesin itu harus dimatikan manual.")) return;
    try {
      const res = await fetch(`/api/wings/nodes?id=${id}`, { method: "DELETE" });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show("Node dihapus");
      const ns = await loadNodes();
      await load(ns[0]?.id ?? null);
    } catch (e) {
      show((e as Error).message, "err");
    }
  };

  const testNode = async () => {
    if (!selected) return;
    setTesting(true);
    try {
      const res = await fetch(`/api/wings/nodes?op=test&id=${selected}`);
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      show(j.ok ? "Wings merespons — node terhubung" : `Gagal: ${j.error ?? "tidak ada respons"}`, j.ok ? "ok" : "err");
    } finally {
      setTesting(false);
    }
  };

  const addPort = async () => {
    if (!selected) return;
    setBusyPort(true);
    try {
      const res = await fetch(`/api/wings/nodes?op=ports&id=${selected}`, {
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
      await load(selected);
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusyPort(false);
    }
  };

  const savePublicPort = async (row: PoolPort, value: string) => {
    if (!selected) return;
    try {
      const res = await fetch(`/api/wings/nodes?op=ports&id=${selected}&port_id=${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ public_port: value ? Number(value) : null }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show(`port ${row.port}: NAT diperbarui`);
      await load(selected);
    } catch (e) {
      show((e as Error).message, "err");
    }
  };

  const removePort = async (row: PoolPort) => {
    if (!selected) return;
    if (!confirm(`Hapus alokasi port ${row.port}?`)) return;
    try {
      const res = await fetch(`/api/wings/nodes?op=ports&id=${selected}&port_id=${row.id}`, { method: "DELETE" });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show(`port ${row.port} dihapus`);
      await load(selected);
    } catch (e) {
      show((e as Error).message, "err");
    }
  };

  const showYaml = async () => {
    if (!selected) return;
    const res = await fetch(`/api/wings/nodes?op=config&id=${selected}`);
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      show(j.error ?? `HTTP ${res.status}`, "err");
      return;
    }
    setYaml(await res.text());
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
          <p>Satu node = satu mesin yang menjalankan Wings + Docker. Domain dasar dipakai semua server di node itu.</p>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load(selected)} /> : null}

      <Panel title="Daftar node" sub={`${nodes.length} mesin`}>
        <div className="list">
          {nodes.map((n) => (
            <div key={n.id} className="row">
              <div className="nm">
                <b>
                  {n.name}
                  {n.id === selected ? " · dipilih" : ""}
                </b>
                <span>
                  <span className="mono">
                    {n.scheme}://{n.fqdn}:{n.daemon_port}
                  </span>
                  {" · "}
                  {n.configured ? "token ada" : "token kosong"}
                </span>
              </div>
              <div className="acts">
                <button className="s" onClick={() => void load(n.id)}>
                  pilih
                </button>
                <button className="s" onClick={() => void removeNode(n.id)}>
                  hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {sys ? (
        <Panel title={`Mesin: ${sys.node.name}`} sub={sys.is_local ? "panel sendiri" : "mesin terpisah"}>
          <div className="pad">
            <div className="grid">
              <div className="card">
                <div className="k">RAM mesin</div>
                <div className="v">{sys.is_local ? gb(sys.memory.total - sys.memory.free) : "—"}</div>
                <div className="s">{sys.is_local ? `dari ${gb(sys.memory.total)}` : "lihat laporan Wings"}</div>
              </div>
              <div className="card">
                <div className="k">Disk volume</div>
                <div className="v">{sys.is_local && sys.disk ? gb(sys.disk.total - sys.disk.free) : "—"}</div>
                <div className="s">{sys.is_local && sys.disk ? `dari ${gb(sys.disk.total)}` : ""}</div>
              </div>
              <div className="card">
                <div className="k">Server / Egg</div>
                <div className="v">
                  {sys.counts.servers} / {sys.counts.eggs}
                </div>
                <div className="s">di node ini</div>
              </div>
              <div className="card">
                <div className="k">Koneksi Wings</div>
                <div className="v">{sys.wings_error ? "gagal" : sys.configured ? "ok" : "—"}</div>
                <div className="s">
                  {sys.wings_error ?? `${sys.node.scheme}://${sys.node.fqdn}:${sys.node.daemon_port}`}
                </div>
              </div>
            </div>
            {sys.is_local ? (
              <p className="hint" style={{ margin: "10px 0 0" }}>
                Uptime {uptime(sys.host.uptime_s)} · {sys.host.hostname} · {sys.host.cpu_count} CPU
              </p>
            ) : null}
            <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
              <button className="s" onClick={() => void testNode()} disabled={testing}>
                {testing ? "menguji…" : "uji koneksi"}
              </button>
              <button className="s" onClick={() => void showYaml()}>
                config.yml node ini
              </button>
            </div>
            {yaml ? (
              <>
                <p className="hint" style={{ margin: "12px 0 6px" }}>
                  Tempel ke <span className="mono">/etc/pterodactyl/config.yml</span> di mesin itu, lalu{" "}
                  <span className="mono">systemctl enable --now wings</span>.
                </p>
                <textarea
                  readOnly
                  value={yaml}
                  rows={Math.min(30, yaml.split("\n").length + 1)}
                  className="mono"
                  style={{ width: "100%", fontSize: 12 }}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </>
            ) : null}
          </div>

          <div className="pad" style={{ borderTop: "1px solid var(--border)" }}>
            <h3 style={{ margin: "0 0 10px" }}>Domain &amp; host publik</h3>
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
              (subdomain dibuat otomatis dari nama server). Domain ini butuh <b>A record</b> ke host publik, dan tiap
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

          <div className="pad" style={{ borderTop: "1px solid var(--border)" }}>
            <h3 style={{ margin: "0 0 10px" }}>Alokasi port ({sys.ports.length})</h3>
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
                <span className="hint">Port publik (NAT, opsional)</span>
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
                  placeholder="mis. java-1"
                  style={{ width: 160 }}
                />
              </label>
              <button type="submit" className="p" disabled={busyPort}>
                {busyPort ? "menambah…" : "Tambah port"}
              </button>
            </form>
            <p className="hint" style={{ margin: "10px 0 0" }}>
              Tiap baris = satu alokasi milik node ini. Server baru mengambil alokasi bebas pertama; port internal
              dipakai Wings untuk bind, port publik yang dibuka router (NAT). Kosongkan port internal untuk memakai
              nomor bebas berikutnya.
            </p>
            {sys.ports.length === 0 ? (
              <p className="mut" style={{ margin: "12px 0 0" }}>
                belum ada alokasi — tambahkan dulu sebelum membuat server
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
                            {" · "}
                            <span className="mono" style={{ fontSize: 12 }}>
                              NAT {p.public_port}→{p.port}
                            </span>
                          </>
                        ) : (
                          " · tanpa NAT"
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

          <div className="pad" style={{ borderTop: "1px solid var(--border)" }}>
            <h3 style={{ margin: "0 0 10px" }}>Alamat server ({sys.allocations.length})</h3>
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
                        {" · "}wings bind{" "}
                        <span className="mono">
                          {a.ip}:{a.port}
                        </span>
                        {a.public_port && a.public_port !== a.port ? (
                          <>
                            {" · "}NAT{" "}
                            <span className="mono">
                              {a.public_port}→{a.port}
                            </span>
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
            <p className="hint" style={{ margin: "10px 0 0" }}>
              Pemain cukup mengetik hostname bila SRV terpasang; tanpa SRV tulis{" "}
              <span className="mono">hostname:port</span>. Semua server di node ini juga bisa dikelola dari{" "}
              <Link href="/servers">Servers</Link>.
            </p>
          </div>

          <div className="pad" style={{ borderTop: "1px solid var(--border)" }}>
            <h3 style={{ margin: "0 0 10px" }}>Tambah node (mesin lain)</h3>
            <p className="hint" style={{ margin: "0 0 12px" }}>
              Wings tidak dipasang dari panel. Di mesin baru: pasang paket Wings, tempel{" "}
              <span className="mono">config.yml</span> dari tombol di atas, lalu jalankan service-nya. Wings memanggil
              panel ini sendiri (<span className="mono">GET /api/remote/servers</span>) dan hanya menerima server yang
              ditugaskan ke node itu.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void createNode();
              }}
              style={{ display: "grid", gap: 12, maxWidth: 620 }}
            >
              <label>
                <span className="hint">Nama node</span>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="node2"
                />
              </label>
              <label>
                <span className="hint">FQDN / IP yang dijangkau panel</span>
                <input
                  value={form.fqdn}
                  onChange={(e) => setForm({ ...form, fqdn: e.target.value })}
                  placeholder="node2.masivastore.my.id"
                  className="mono"
                />
              </label>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <label>
                  <span className="hint">Skema</span>
                  <select value={form.scheme} onChange={(e) => setForm({ ...form, scheme: e.target.value })}>
                    <option value="http">http</option>
                    <option value="https">https</option>
                  </select>
                </label>
                <label>
                  <span className="hint">Daemon port</span>
                  <input
                    value={form.daemon_port}
                    onChange={(e) => setForm({ ...form, daemon_port: e.target.value.replace(/\D/g, "") })}
                    style={{ width: 110 }}
                  />
                </label>
                <label>
                  <span className="hint">SFTP port</span>
                  <input
                    value={form.sftp_port}
                    onChange={(e) => setForm({ ...form, sftp_port: e.target.value.replace(/\D/g, "") })}
                    style={{ width: 110 }}
                  />
                </label>
              </div>
              <label>
                <span className="hint">Domain dasar node (opsional)</span>
                <input
                  value={form.domain}
                  onChange={(e) => setForm({ ...form, domain: e.target.value })}
                  placeholder="play2.masivastore.my.id"
                  className="mono"
                />
              </label>
              <label>
                <span className="hint">Host publik (opsional — IP yang diketik pemain)</span>
                <input
                  value={form.public_host}
                  onChange={(e) => setForm({ ...form, public_host: e.target.value })}
                  placeholder="103.x.x.x"
                  className="mono"
                />
              </label>
              <div>
                <button type="submit" className="p" disabled={creating || !form.name || !form.fqdn}>
                  {creating ? "menambah…" : "Tambah node"}
                </button>
              </div>
            </form>
            <p className="hint" style={{ margin: "12px 0 0" }}>
              Node di balik NAT: panel harus bisa menjangkau <span className="mono">daemon_port</span> di mesin itu.
              Kalau tidak, teruskan port publik ke daemon port di router, atau sambungkan antar mesin lewat
              WireGuard/Tailscale. Token node terpilih: <span className="mono">{sys.token_id_masked ?? "—"}</span> ·
              UUID: <span className="mono">{sys.node_uuid ?? "—"}</span>
            </p>
          </div>
        </Panel>
      ) : null}
    </>
  );
}
