"use client";

// Halaman Node: daftar mesin Wings. Semua setelan per mesin (alokasi port,
// resource, uji koneksi, config.yml) ada di halaman detail /node/<id>.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { useToast } from "@/components/providers/ToastProvider";

type LocationRow = { id: number; short: string; description: string };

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
  location_id: number | null;
  sftp_enabled: boolean;
  token_id_masked: string | null;
  configured: boolean;
};

const emptyNew = {
  name: "",
  fqdn: "",
  scheme: "http",
  daemon_port: "8080",
  sftp_port: "2022",
  domain: "",
  public_host: "",
  location_id: "" as number | "",
};

export default function NodePage() {
  const { show } = useToast();
  const [nodes, setNodes] = useState<NodeRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [form, setForm] = useState<typeof emptyNew>(emptyNew);
  const [creating, setCreating] = useState(false);
  const [newLoc, setNewLoc] = useState("");
  const [newLocDesc, setNewLocDesc] = useState("");
  const [busyLoc, setBusyLoc] = useState(false);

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
  }, []);

  const loadLocations = useCallback(async () => {
    const res = await fetch("/api/wings/locations");
    const j = (await res.json().catch(() => null)) as LocationRow[] | { error?: string } | null;
    if (!res.ok || !Array.isArray(j)) throw new Error((j as { error?: string })?.error ?? `HTTP ${res.status}`);
    setLocations(j);
  }, []);

  const addLocation = async () => {
    if (!newLoc.trim()) return;
    setBusyLoc(true);
    try {
      const res = await fetch("/api/wings/locations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ short: newLoc.trim(), description: newLocDesc.trim() }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; id?: number };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show(`lokasi ${newLoc.trim()} dibuat — sekarang node bisa ditambahkan`);
      setNewLoc("");
      setNewLocDesc("");
      await loadLocations();
      setForm((f) => ({ ...f, location_id: f.location_id === "" && j.id ? j.id : f.location_id }));
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusyLoc(false);
    }
  };

  const removeLocation = async (loc: LocationRow) => {
    if (!confirm(`Hapus lokasi "${loc.short}"? Node di dalamnya harus dipindah dulu.`)) return;
    try {
      const res = await fetch(`/api/wings/locations?id=${loc.id}`, { method: "DELETE" });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show("lokasi dihapus");
      await loadLocations();
      await loadNodes();
    } catch (e) {
      show((e as Error).message, "err");
    }
  };


  useEffect(() => {
    if (allowed !== true) return;
    setError(null);
    void loadNodes().catch((e: unknown) => setError((e as Error).message));
    void loadLocations().catch((e: unknown) => setError((e as Error).message));
  }, [allowed, loadNodes, loadLocations]);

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
          location_id: form.location_id === "" ? 0 : form.location_id,
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; node?: NodeRow };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setForm({ ...emptyNew, location_id: form.location_id });
      await loadNodes();
      show("Node ditambahkan — buka detailnya untuk config.yml dan alokasi port");
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setCreating(false);
    }
  };

  const saveNodeLocation = async (node: NodeRow, locationId: number) => {
    try {
      const res = await fetch("/api/wings/nodes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: node.id, location_id: locationId }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show(`node ${node.name} dipindah lokasi`);
      await loadNodes();
    } catch (e) {
      show((e as Error).message, "err");
    }
  };

  const removeNode = async (id: number) => {
    if (!confirm("Hapus node ini dari panel? Wings di mesin itu harus dimatikan manual.")) return;
    try {
      const res = await fetch(`/api/wings/nodes?id=${id}`, { method: "DELETE" });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show("Node dihapus");
      await loadNodes();
    } catch (e) {
      show((e as Error).message, "err");
    }
  };

  if (allowed === false) {
    return (
      <p className="pad mut">
        Halaman Node hanya untuk admin. Server Anda ada di <Link href="/servers">Servers</Link>.
      </p>
    );
  }

  return (
    <>
      <div className="ph">
        <div>
          <h1>Node</h1>
          <p>
            Satu node = satu mesin yang menjalankan Wings + Docker. Alokasi port, resource, uji koneksi, dan config.yml
            ada di halaman detail tiap node.
          </p>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void loadNodes()} /> : null}

      <Panel title="Lokasi" sub={`${locations.length} lokasi`}>
        <div className="pad">
          <p className="hint" style={{ margin: "0 0 12px" }}>
            Lokasi dikelompokkan lebih dulu, baru node. Node wajib punya lokasi (sama seperti Pterodactyl), karena
            port publik & region ditampilkan per lokasi ke klien.
          </p>
          <div className="list">
            {locations.length === 0 ? (
              <p className="hint" style={{ margin: 0 }}>
                Belum ada lokasi — buat satu di bawah sebelum menambah node.
              </p>
            ) : (
              locations.map((l) => (
                <div key={l.id} className="row">
                  <div className="nm">
                    <b>{l.short}</b>
                    <span>
                      {l.description || "tanpa deskripsi"}
                      {" · "}
                      {nodes.filter((n) => n.location_id === l.id).length} node
                    </span>
                  </div>
                  <div className="acts">
                    <button className="s" onClick={() => void removeLocation(l)}>
                      hapus
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
            <input
              value={newLoc}
              onChange={(e) => setNewLoc(e.target.value)}
              placeholder="Jakarta-1"
              style={{ maxWidth: 200 }}
            />
            <input
              value={newLocDesc}
              onChange={(e) => setNewLocDesc(e.target.value)}
              placeholder="deskripsi (opsional)"
              style={{ maxWidth: 260 }}
            />
            <button className="p" onClick={() => void addLocation()} disabled={busyLoc || !newLoc.trim()}>
              {busyLoc ? "menyimpan…" : "Tambah lokasi"}
            </button>
          </div>
        </div>
      </Panel>

      <Panel title="Daftar node" sub={`${nodes.length} mesin`}>
        <div className="list">
          {nodes.map((n) => (
            <div key={n.id} className="row">
              <div className="nm">
                <b>{n.name}</b>
                <span>
                  <span className="mono">
                    {n.scheme}://{n.fqdn}:{n.daemon_port}
                  </span>
                  {" · "}
                  {n.configured ? "token ada" : "token kosong"}
                  {n.behind_proxy ? " · di balik proxy panel" : ""}
                  {n.domain ? ` · ${n.domain}` : null}
                  {n.sftp_enabled ? ` · sftp :${n.sftp_port}` : " · sftp mati"}
                </span>
              </div>
              <div className="acts">
                <select
                  value={n.location_id ?? ""}
                  onChange={(e) => void saveNodeLocation(n, Number(e.target.value))}
                  style={{ maxWidth: 160 }}
                >
                  <option value="">— tanpa lokasi —</option>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.short}
                    </option>
                  ))}
                </select>
                <Link href={`/node/${n.id}`} className="s">
                  detail
                </Link>
                <button className="s" onClick={() => void removeNode(n.id)}>
                  hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Tambah node (mesin lain)">
        <div className="pad">
          <p className="hint" style={{ margin: "0 0 12px" }}>
            Wings tidak dipasang dari panel. Di mesin baru: pasang paket Wings, tempel{" "}
            <span className="mono">config.yml</span> dari tab config.yml di detail node, lalu jalankan service-nya.
            Wings memanggil panel ini sendiri (<span className="mono">GET /api/remote/servers</span>) dan hanya menerima
            server yang ditugaskan ke node itu.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void createNode();
            }}
            style={{ display: "grid", gap: 12, maxWidth: 620 }}
          >
            <label>
              <span className="hint">Lokasi (wajib)</span>
              <select
                value={form.location_id}
                onChange={(e) => setForm({ ...form, location_id: e.target.value ? Number(e.target.value) : "" })}
              >
                <option value="">— pilih lokasi —</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.short}
                  </option>
                ))}
              </select>
            </label>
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
            Kalau tidak, teruskan port publik ke daemon port di router, sambungkan lewat WireGuard/Tailscale, atau
            tandai node <em>di balik proxy panel</em> supaya browser masuk lewat{" "}
            <span className="mono">/wings-node&lt;id&gt;/</span> di nginx.
          </p>
        </div>
      </Panel>
    </>
  );
}
