"use client";

import { useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/ui/Panel";
import { useFetch } from "@/hooks/useFetch";
import { useToast } from "@/components/providers/ToastProvider";
import { jdel, jpatch, jpost } from "@/lib/api";
import type { NodeView } from "@/lib/types";

export default function NodesPage() {
  const { show } = useToast();
  const { data, loading, error, reload } = useFetch<{ hosts?: NodeView[] }>("/api/hosts");
  const [host, setHost] = useState({ host: "", user: "root", sshPort: "22", password: "" });
  const [ensuring, setEnsuring] = useState(false);
  const [ensureNote, setEnsureNote] = useState<string | null>(null);

  const ensure = async () => {
    if (!host.host.trim()) return show("IP/host tujuan wajib", "err");
    setEnsuring(true);
    setEnsureNote(null);
    try {
      const res = await jpost<{ ok?: boolean; note?: string; error?: string; stage?: string }>("/api/hosts/ensure", {
        host: host.host.trim(),
        user: host.user.trim() || "root",
        sshPort: Number(host.sshPort) || 22,
        password: host.password,
      });
      if (!res.ok) {
        setEnsureNote(`✗ ${res.error ?? "agent gagal diverifikasi"}`);
        show(`gagal: ${res.error ?? "agent gagal"}`, "err");
      } else {
        setEnsureNote(`✓ ${res.note ?? "agent siap"}`);
        show(res.note ?? "agent siap");
        reload();
      }
    } catch (e) {
      setEnsureNote(`✗ ${(e as Error).message}`);
      show(`gagal: ${(e as Error).message}`, "err");
    } finally {
      setEnsuring(false);
    }
  };

  const nodes = data?.hosts ?? [];

  const remove = async (ip: string) => {
    if (!window.confirm(`Hapus node ${ip} dari registry?`)) return;
    try {
      await jdel(`/api/hosts?host=${encodeURIComponent(ip)}`);
      show(`node ${ip} dihapus`);
      reload();
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    }
  };

  return (
    <>
      <div className="ph">
        <div>
          <h1>Node</h1>
          <p>Satu node = satu mesin dengan base agent. Server dibuat di dalam node.</p>
        </div>
        <div className="act">
          <Link className="btn" href="/new" style={{ textDecoration: "none" }}>
            ← Buat server
          </Link>
        </div>
      </div>

      <Panel title="Node terpasang">
        <div className="pad">
          <ul className="tasks">
            {loading ? (
              <li>
                <span className="box" />
                <span className="nm">memuat…</span>
              </li>
            ) : null}
            {error ? (
              <li>
                <span className="box">×</span>
                <span className="nm">{error}</span>
              </li>
            ) : null}
            {nodes.length === 0 && !loading && !error ? (
              <li>
                <span className="box" />
                <span className="nm">belum ada node — pasang agent di bawah</span>
              </li>
            ) : null}
            {nodes.map((n) => (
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
                <span className="tm" style={{ textAlign: "right" }}>
                  {n.agentUp ? "agent hidup" : "tak terjangkau"}
                </span>
                <Link className="btn ghost" href="/new" style={{ textDecoration: "none" }}>
                  {n.servers.length === 0 ? "Buat server" : "Tambah server"}
                </Link>
                <NodePorts n={n} onSaved={reload} />
                <NodeDetail n={n} onSaved={reload} />
                {n.agentUp ? null : (
                  <button type="button" className="btn ghost" onClick={() => void remove(n.host)}>
                    Hapus
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </Panel>

      <Panel title="Pasang agent di mesin baru">
        <div className="pad">
          <div className="set-grid">
            <div className="set">
              <label htmlFor="nd-host">IP / host tujuan</label>
              <input
                id="nd-host"
                type="text"
                value={host.host}
                onChange={(e) => setHost({ ...host, host: e.target.value })}
                placeholder="192.168.1.64"
              />
            </div>
            <div className="set">
              <label htmlFor="nd-user">User SSH</label>
              <input
                id="nd-user"
                type="text"
                value={host.user}
                onChange={(e) => setHost({ ...host, user: e.target.value })}
                placeholder="root"
              />
            </div>
            <div className="set">
              <label htmlFor="nd-port">Port SSH</label>
              <input
                id="nd-port"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                pattern="[0-9]*"
                value={host.sshPort}
                onFocus={(e) => e.currentTarget.select()}
                onMouseUp={(e) => e.preventDefault()}
                onChange={(e) => setHost({ ...host, sshPort: e.target.value.replace(/\D/g, "").slice(0, 5) })}
                placeholder="22"
              />
            </div>
            <div className="set">
              <label htmlFor="nd-pass">Password SSH</label>
              <input
                id="nd-pass"
                type="password"
                value={host.password}
                onChange={(e) => setHost({ ...host, password: e.target.value })}
                placeholder="hanya dipakai sekali, tidak disimpan"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="btns" style={{ marginTop: 12 }}>
            <button type="button" onClick={() => void ensure()} disabled={ensuring}>
              {ensuring ? "Memeriksa…" : "Pasang / verifikasi agent"}
            </button>
          </div>
          {ensureNote ? (
            <p className="hint" style={{ margin: "10px 0 0" }}>
              {ensureNote}
            </p>
          ) : null}
          <p className="hint" style={{ margin: "10px 0 0" }}>
            Butuh <code>sshpass</code> di mesin panel. Untuk user non-root, akunnya harus punya <code>sudo</code>{" "}
            NOPASSWD. Password tidak disimpan di mana pun.
          </p>
        </div>
      </Panel>
    </>
  );
}

/** Domain dasar + daftar port node — dipakai wizard untuk server baru di node ini. */
function NodePorts({ n, onSaved }: { n: NodeView; onSaved: () => void }) {
  const { show } = useToast();
  const [open, setOpen] = useState(false);
  const [domain, setDomain] = useState(n.domain ?? "");
  // Raw string (bukan number[]) supaya input bisa dikosongkan saat mengetik.
  const [listenText, setListenText] = useState((n.ports ?? []).join(", "));
  const [pubText, setPubText] = useState((n.port_pairs ?? []).map(([, pub]) => pub).join(", "));
  const [busy, setBusy] = useState(false);

  const parse = (s: string): number[] =>
    s
      .split(",")
      .map((x) => Number(x.trim()))
      .filter((p) => Number.isInteger(p) && p > 0 && p <= 65535);

  const save = async () => {
    const listen = parse(listenText);
    const pubs = parse(pubText);
    const pairs: Array<[number, number]> = listen.map((p, i) => [p, pubs[i] ?? p]);
    setBusy(true);
    try {
      await jpost("/api/hosts", { host: n.host, domain, ports: listen, port_pairs: pairs });
      show("domain & port node disimpan");
      setOpen(false);
      onSaved();
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button type="button" className="btn ghost" onClick={() => setOpen(true)}>
        {n.domain ? `${n.domain} · ${(n.ports ?? []).join(", ") || "tanpa port"}` : "Atur domain & port"}
      </button>
    );
  }
  return (
    <span className="btns" style={{ gap: 4, flexWrap: "wrap", justifyContent: "flex-end", alignItems: "flex-end" }}>
      <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11 }}>
        Domain
        <input
          type="text"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="domain.base"
          aria-label="Domain node"
          style={{ width: 110 }}
        />
      </label>
      <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11 }}>
        Listen port
        <input
          type="text"
          value={listenText}
          onChange={(e) => setListenText(e.target.value)}
          placeholder="22702, 22703"
          aria-label="Port listen"
          style={{ width: 150 }}
        />
      </label>
      <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 11 }}>
        Public port
        <input
          type="text"
          value={pubText}
          onChange={(e) => setPubText(e.target.value)}
          placeholder="30064, 30065"
          aria-label="Port publik"
          style={{ width: 150 }}
        />
      </label>
      <button type="button" className="p" disabled={busy} onClick={() => void save()}>
        {busy ? "…" : "Simpan"}
      </button>
      <button type="button" className="ghost" onClick={() => setOpen(false)}>
        Batal
      </button>
    </span>
  );
}

/** Detail node: resource, domain, pasangan port listen→publik, daftar server.
 *  Domain & port bisa diubah/hapus langsung di sini (PATCH /api/hosts). */
function NodeDetail({ n, onSaved }: { n: NodeView; onSaved: () => void }) {
  const { show } = useToast();
  const [open, setOpen] = useState(false);
  const cap = n.capacity;
  const pairs = n.port_pairs?.length
    ? n.port_pairs
    : (n.ports ?? []).map((p): [number, number] => [p, p]);

  const [domain, setDomain] = useState(n.domain ?? "");
  const [editDomain, setEditDomain] = useState(false);
  const [busy, setBusy] = useState(false);

  const persist = async (nextDomain: string, nextPairs: Array<[number, number]>) => {
    setBusy(true);
    try {
      await jpatch("/api/hosts", {
        host: n.host,
        domain: nextDomain,
        ports: nextPairs.map(([l]) => l),
        port_pairs: nextPairs,
      });
      show("node diperbarui");
      onSaved();
      return true;
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveDomain = async () => {
    if (await persist(domain.trim().toLowerCase(), pairs)) setEditDomain(false);
  };

  const delPort = async (listen: number) => {
    if (!window.confirm(`Hapus port ${listen} dari node ${n.host}?`)) return;
    await persist(n.domain ?? "", pairs.filter(([l]) => l !== listen));
  };

  const editPort = async (listen: number) => {
    const cur = pairs.find(([l]) => l === listen);
    const raw = window.prompt(`Port listen → publik (pisahkan "→" atau spasi) untuk ${listen}:`, cur ? `${cur[0]} → ${cur[1]}` : `${listen}`);
    if (raw == null) return;
    const nums = raw.split(/[^0-9]+/).map(Number).filter((x) => x > 0 && x <= 65535);
    if (nums.length === 0) return show("port tidak valid", "err");
    const next: [number, number] = [nums[0], nums[1] ?? nums[0]];
    const rest = pairs.filter(([l]) => l !== listen);
    await persist(n.domain ?? "", [...rest, next]);
  };

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
      <button type="button" className="btn ghost" onClick={() => setOpen((v) => !v)}>
        {open ? "Tutup detail" : "Detail"}
      </button>
      {open ? (
        <span className="mono" style={{ fontSize: 11.5, textAlign: "left", lineHeight: 1.5 }}>
          <b>Resource</b>
          {cap ? (
            <>
              <br />CPU {cap.cores} core · RAM {cap.mem_mb} MB
              <br />terjatah {cap.alloc_mem_mb} MB · CPU {cap.alloc_cpu_pct}%
              <br />sisa {cap.free_mem_mb} MB · CPU {cap.free_cpu_pct}%
              <br />disk bebas {cap.disk_gb_free} GB
            </>
          ) : (
            <><br />{n.agentUp ? `tak terbaca — ${n.capacityError ?? "agent lama"}` : "agent tak terjangkau"}</>
          )}

          <br /><b>Domain</b>
          {editDomain ? (
            <span className="btns" style={{ gap: 4, marginTop: 2 }}>
              <input
                type="text"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="domain.base"
                aria-label="Domain node"
                style={{ width: 140 }}
              />
              <button type="button" className="p" disabled={busy} onClick={() => void saveDomain()}>Simpan</button>
              <button type="button" className="ghost" onClick={() => { setEditDomain(false); setDomain(n.domain ?? ""); }}>Batal</button>
            </span>
          ) : (
            <>
              <br />{n.domain || "(belum diset)"}
              <br />
              <button type="button" className="btn ghost" onClick={() => setEditDomain(true)}>Ubah domain</button>
            </>
          )}

          <br /><b>Port (listen → publik)</b>
          {pairs.length === 0 ? (
            <><br />—</>
          ) : (
            pairs.map(([l, pub]) => (
              <span key={l}>
                <br />{l}{pub !== l ? ` → ${pub}` : ""}{" "}
                <button type="button" className="btn ghost" disabled={busy} onClick={() => void editPort(l)}>ubah</button>{" "}
                <button type="button" className="btn ghost" disabled={busy} onClick={() => void delPort(l)}>hapus</button>
              </span>
            ))
          )}

          <br /><b>Server ({n.servers.length})</b>
          {n.servers.length === 0 ? (
            <><br />—</>
          ) : (
            n.servers.map((s) => (
              <span key={s.id}>
                <br />{s.name}:{s.port}
              </span>
            ))
          )}
        </span>
      ) : null}
    </span>
  );
}
