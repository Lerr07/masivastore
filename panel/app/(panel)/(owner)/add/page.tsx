"use client";

import { useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/ui/Panel";
import { useFetch } from "@/hooks/useFetch";
import { useToast } from "@/components/providers/ToastProvider";
import { jdel, jpatch, jpost } from "@/lib/api";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { NodeView } from "@/lib/types";

export default function NodesPage() {
  const { confirm, ui } = useConfirmDialog();
  const { show } = useToast();
  const { data, loading, error, reload } = useFetch<{ hosts?: NodeView[] }>("/api/hosts");
  const [host, setHost] = useState({ host: "", user: "root", sshPort: "22", password: "" });
  const [ensuring, setEnsuring] = useState(false);
  const [ensureNote, setEnsureNote] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState<string | null>(null);
  const [portsOpen, setPortsOpen] = useState<string | null>(null);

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
    if (
      !(await confirm({
        title: `Hapus node ${ip} dari registry?`,
        detail: "Server di node ini hilang dari panel. Minecraft di mesinnya tidak ikut dimatikan.",
        confirmLabel: "Hapus node",
        destructive: true,
      }))
    )
      return;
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
      {ui}
      <div className="ph">
        <div>
          <h1>Node</h1>
          <p>Satu node = satu mesin dengan base agent. Server dibuat di dalam node.</p>
        </div>
        <div className="act">
          <Link className="btn" href="/new" style={{ textDecoration: "none" }}>
            Buat server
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
              <li key={n.host} className="node-row">
                <span className="node-head">
                    <span className={n.agentUp ? "box ok" : "box"} aria-hidden="true">
                      {n.agentUp ? "✓" : "×"}
                    </span>
                    <span className="nm">
                      {n.host}
                      <span className="tm" style={{ marginLeft: 8 }}>
                        {n.agentUp ? "agent hidup" : "tak terjangkau"}
                      </span>
                    </span>
                    <span className="node-acts">
                      <NodePortsToggle
                        open={portsOpen === n.host}
                        onToggle={() => {
                          // Satu panel per baris: keduanya menempati slot yang sama.
                          setPortsOpen(portsOpen === n.host ? null : n.host);
                          setDetailOpen(null);
                        }}
                      />
                      <NodeDetailToggle
                        open={detailOpen === n.host}
                        onToggle={() => {
                          setDetailOpen(detailOpen === n.host ? null : n.host);
                          setPortsOpen(null);
                        }}
                      />
                      <Link className="btn ghost node-cta" href="/new" style={{ textDecoration: "none" }}>
                        {n.servers.length === 0 ? "Buat server" : "Tambah server"}
                      </Link>
                      {n.agentUp ? null : (
                        <button type="button" className="btn ghost" onClick={() => void remove(n.host)}>
                          Hapus
                        </button>
                      )}
                    </span>
                  </span>
                  <span className="node-meta">
                    {n.domain ? (
                      <span><span className="k">Domain</span> {n.domain}</span>
                    ) : null}
                    <span>
                      <span className="k">Port</span>{" "}
                      {(n.ports ?? []).length ? (n.ports ?? []).join(", ") : "—"}
                    </span>
                    <span>
                      <span className="k">Server</span>{" "}
                      {n.servers.length === 0
                        ? "belum ada"
                        : n.servers.map((s) => `${s.name}:${s.port}`).join(", ")}
                    </span>
                  </span>
                  {portsOpen === n.host ? <NodePorts n={n} onSaved={reload} /> : null}
                  {detailOpen === n.host ? <NodeDetail n={n} onSaved={reload} /> : null}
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

/** Toggle panel domain + pool port node (dipakai wizard untuk server baru). */
function NodePortsToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="btn ghost" aria-expanded={open} onClick={onToggle}>
      {open ? "Tutup port" : "Atur domain & port"}
    </button>
  );
}

/** Rentang "25565" atau "25565-25570" → daftar port; null kalau tidak valid. */
function expandPorts(s: string): number[] | null {
  const t = s.trim();
  if (!t) return null;
  const m = t.match(/^(\d{1,5})\s*(?:[-–]\s*(\d{1,5}))?$/);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  if (!(a > 0 && b > 0 && a <= 65535 && b <= 65535) || b < a || b - a > 255) return null;
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

/** Domain + alokasi port node, pola Pterodactyl: tabel alokasi + form assign. */
function NodePorts({ n, onSaved }: { n: NodeView; onSaved: () => void }) {
  const { confirm, ui } = useConfirmDialog();
  const { show } = useToast();
  const [domain, setDomain] = useState(n.domain ?? "");
  const [listenIn, setListenIn] = useState("");
  const [pubIn, setPubIn] = useState("");
  const [busy, setBusy] = useState(false);

  const pairs: Array<[number, number]> = n.port_pairs?.length
    ? n.port_pairs
    : (n.ports ?? []).map((p): [number, number] => [p, p]);

  const persist = async (nextDomain: string, nextPairs: Array<[number, number]>) => {
    setBusy(true);
    try {
      /* PATCH, bukan POST: POST /api/hosts mengalokasikan port berikutnya
         (alloc-port), jadi form ini dulu selalu berakhir "port node penuh". */
      await jpatch("/api/hosts", {
        host: n.host,
        domain: nextDomain,
        ports: nextPairs.map(([l]) => l),
        port_pairs: nextPairs,
      });
      onSaved();
      return true;
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const assign = async () => {
    const ls = expandPorts(listenIn);
    if (!ls) return show("port tidak valid — isi 25565 atau 25565-25570", "err");
    const ps = pubIn.trim() ? expandPorts(pubIn) : null;
    if (pubIn.trim() && !ps) return show("public port tidak valid", "err");
    if (ps && ps.length !== 1 && ps.length !== ls.length)
      return show("jumlah public harus 1 atau sama dengan jumlah listen", "err");
    const clash = ls.find((l) => pairs.some(([p]) => p === l));
    if (clash) return show(`port ${clash} sudah dialokasikan`, "err");
    const add = ls.map((l, i): [number, number] => [l, ps ? (ps.length === 1 ? ps[0] : ps[i]) : l]);
    if (await persist(domain, [...pairs, ...add])) {
      setListenIn("");
      setPubIn("");
      show(`${add.length} alokasi ditambahkan`);
    }
  };

  const editPort = async (listen: number) => {
    const cur = pairs.find(([l]) => l === listen)!;
    const raw = window.prompt(`Port ${listen} — listen → publik:`, `${cur[0]} → ${cur[1]}`);
    if (raw == null) return;
    const nums = raw.split(/[^0-9]+/).map(Number).filter((x) => x > 0 && x <= 65535);
    if (nums.length === 0) return show("port tidak valid", "err");
    // Public lama dipertahankan bila hanya listen yang diubah: port eksternal
    // server yang sedang jalan tidak boleh ikut berpindah.
    const next: [number, number] = [nums[0], nums[1] ?? cur[1]];
    if (pairs.some(([l]) => l === next[0]) ) return show(`port ${next[0]} sudah dipakai`, "err");
    // map(), bukan filter+append: posisi baris tidak meloncat ke bawah.
    if (await persist(domain, pairs.map((p) => (p === cur ? next : p)))) show("alokasi diperbarui");
  };

  const delPort = async (listen: number) => {
    if (
      !(await confirm({
        title: `Hapus alokasi port ${listen}?`,
        detail: "Pemain tidak bisa lagi masuk lewat port publik ini.",
        confirmLabel: "Hapus port",
        destructive: true,
      }))
    )
      return;
    if (await persist(domain, pairs.filter(([l]) => l !== listen))) show(`alokasi ${listen} dihapus`);
  };

  const saveDomain = async () => {
    if (await persist(domain.trim().toLowerCase(), pairs)) show("domain node disimpan");
  };

  return (
    <>
    <span className="node-detail node-form">
      {ui}
      <span className="dsec">
        <span className="form-row">
          <span className="dk">Domain</span>
          <input
            type="text"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="domain.base"
            aria-label="Domain node"
          />
          <button type="button" className="p" disabled={busy} onClick={() => void saveDomain()}>
            Simpan
          </button>
        </span>
      </span>

      <span className="dsec">
        <span className="sect">Alokasi terpasang</span>
        {pairs.length === 0 ? (
          <span className="mut" style={{ fontSize: 12 }}>belum ada alokasi</span>
        ) : (
          <table className="port-table">
            <thead>
              <tr>
                <th>Port</th>
                <th>Publik</th>
                <th className="acts">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {pairs.map(([l, p]) => (
                <tr key={l}>
                  <td className="mono">{l}</td>
                  <td className="mono">{p === l ? "—" : p}</td>
                  <td className="acts">
                    <button type="button" className="btn ghost" disabled={busy} onClick={() => void editPort(l)}>
                      ubah
                    </button>
                    <button type="button" className="btn ghost d" disabled={busy} onClick={() => void delPort(l)}>
                      hapus
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </span>

      <span className="dsec">
        <span className="sect">Tambah alokasi</span>
        <span className="assign-row">
          <input
            type="text"
            inputMode="numeric"
            value={listenIn}
            onChange={(e) => setListenIn(e.target.value)}
            placeholder="25565 atau 25565-25570"
            aria-label="Port listen baru"
          />
          <input
            type="text"
            inputMode="numeric"
            value={pubIn}
            onChange={(e) => setPubIn(e.target.value)}
            placeholder="publik (opsional)"
            aria-label="Port publik baru"
          />
          <button type="button" className="p" disabled={busy || !listenIn.trim()} onClick={() => void assign()}>
            Tambah
          </button>
        </span>
        <span className="hint">Tanpa public = port sama. Rentang "25565-25570" menambah tiap port.</span>
      </span>
    </span>
    </>
  );
}

/** Tombol toggle detail node (di header baris). */
function NodeDetailToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="btn ghost" aria-expanded={open} onClick={onToggle}>
      {open ? "Tutup detail" : "Detail"}
    </button>
  );
}

/** Detail node: resource, domain, pasangan port listen→publik, daftar server.
 *  Domain & port bisa diubah/hapus langsung di sini (PATCH /api/hosts). */
function NodeDetail({ n, onSaved }: { n: NodeView; onSaved: () => void }) {
  const { confirm, ui } = useConfirmDialog();
  const { show } = useToast();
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
    if (
      !(await confirm({
        title: `Hapus port ${listen} dari node ${n.host}?`,
        detail: "Pemain tidak bisa lagi masuk lewat port publik ini.",
        confirmLabel: "Hapus port",
        destructive: true,
      }))
    )
      return;
    await persist(n.domain ?? "", pairs.filter(([l]) => l !== listen));
  };

  const editPort = async (listen: number) => {
    const cur = pairs.find(([l]) => l === listen);
    const raw = window.prompt(`Port listen → publik (pisahkan "→" atau spasi) untuk ${listen}:`, cur ? `${cur[0]} → ${cur[1]}` : `${listen}`);
    if (raw == null) return;
    const nums = raw.split(/[^0-9]+/).map(Number).filter((x) => x > 0 && x <= 65535);
    if (nums.length === 0) return show("port tidak valid", "err");
    // Ganti listen saja → pertahankan pemetaan publik yang sudah ada, supaya
    // port eksternal server yang sedang jalan tidak ikut berubah.
    const next: [number, number] = [nums[0], nums[1] ?? cur?.[1] ?? nums[0]];
    if (pairs.some(([l], i) => l === next[0] && pairs[i] !== cur)) return show(`port ${next[0]} sudah dipakai`, "err");
    // map(), bukan filter+append: posisi baris tidak meloncat ke bawah.
    await persist(n.domain ?? "", pairs.map((p) => (p === cur ? next : p)));
  };

  return (
    <>
    <span className="node-detail">
      {ui}
      <span className="dk">Resource</span>
      <span className="dv">
        {cap ? (
          <>
            {cap.cores} core · {cap.mem_mb} MB
            <br />dialokasikan {cap.alloc_mem_mb} MB · {cap.alloc_cpu_pct}%
            <br />sisa {cap.free_mem_mb} MB · {cap.free_cpu_pct}%
            <br />disk bebas {cap.disk_gb_free} GB
          </>
        ) : n.agentUp ? (
          `tak terbaca — ${n.capacityError ?? "agent lama"}`
        ) : (
          "agent tak terjangkau"
        )}
      </span>

      <span className="dk">Domain</span>
      <span className="dv">
        {editDomain ? (
          <span className="btns" style={{ gap: 4 }}>
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="domain.base"
              aria-label="Domain node"
              style={{ width: 150 }}
            />
            <button type="button" className="p" disabled={busy} onClick={() => void saveDomain()}>Simpan</button>
            <button type="button" className="ghost" onClick={() => { setEditDomain(false); setDomain(n.domain ?? ""); }}>Batal</button>
          </span>
        ) : (
          <span className="btns" style={{ gap: 6 }}>
            <span className="mono">{n.domain || "(belum diset)"}</span>
            <button type="button" className="btn ghost" onClick={() => setEditDomain(true)}>Ubah</button>
          </span>
        )}
      </span>

      {pairs.length > 0 ? (
        <>
          <span className="dk">Port</span>
          <span className="dv">
            <span className="ports">
              {pairs.map(([l, pub]) => (
                <span key={l} className="port-line">
                  <span className="mono">{l}{pub !== l ? ` → ${pub}` : ""}</span>
                  <button type="button" className="btn ghost" disabled={busy} onClick={() => void editPort(l)}>ubah</button>
                  <button type="button" className="btn ghost d" disabled={busy} onClick={() => void delPort(l)}>hapus</button>
                </span>
              ))}
            </span>
          </span>
        </>
      ) : null}

      {n.servers.length > 0 ? (
        <>
          <span className="dk">Server</span>
          <span className="dv">
            <span className="ports">
              {n.servers.map((s) => (
                <span key={s.id} className="mono">{s.name}:{s.port}</span>
              ))}
            </span>
          </span>
        </>
      ) : null}
    </span>
    </>
  );
}
