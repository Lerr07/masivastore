"use client";

// Daftar server Wings + form buat server dari egg.
//
// Tiga aturan yang dijaga di sini:
//   1. Keadaan tidak pernah ditebak. Wings yang bisu dilaporkan sebagai
//      "tak menjawab", bukan "berhenti" dan bukan "tak diketahui".
//   2. Aksi berbahaya butuh konfirmasi dan selalu menyebut nama servernya.
//   3. Daftar menyegarkan diri sendiri dan meninggalkan jejak waktu, supaya
//      status basi bisa dikenali tanpa menebak.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/providers/ToastProvider";
import { Icon } from "@/components/shell/Icon";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorBanner, SkeletonLines } from "@/components/ui/States";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { copyText } from "@/lib/clipboard";

/** Sebab ketidaktahuan dibedakan: Wings diam vs Wings menolak. */
type Probe = "live" | "timeout" | "error";

type Row = {
  uuid: string;
  name: string;
  egg: string;
  image: string;
  memory_mb: number;
  allocation: string;
  public_port: number | null;
  state: string | null;
  state_probe: Probe;
  install_status: string | null;
  provision_status: string | null;
  provision_error: string | null;
  geyser: number | boolean;
  owner_id: number | null;
  node_id: number | null;
  node: string;
  hostname: string | null;
  can_manage: boolean;
  domain: string | null;
};

type EggRow = { id: number; name: string; images: Record<string, string>; nest_id: number | null; nest: string | null };
type UserRow = { id: number; username: string; name: string; role: string };
type NodeRow = { id: number; name: string; fqdn: string; location_id: number | null };
type LocRow = { id: number; short: string };

/** Nyawa satu baris: keadaan yang dilaporkan, atau sebab ketidaktahuannya. */
type Life = "running" | "starting" | "stopped" | "crashed" | "silent" | "refused";

const LIFE: Record<Life, { word: string; cls: string; hint: string }> = {
  running: { word: "hidup", cls: "chip chipok", hint: "" },
  starting: { word: "menyala", cls: "chip chipp", hint: "service aktif, dunia belum selesai dimuat" },
  stopped: { word: "berhenti", cls: "chip", hint: "" },
  crashed: { word: "gagal", cls: "chip chipbad", hint: "" },
  // Wings tidak menjawab dalam batas waktu — panel buta, bukan server mati.
  silent: {
    word: "tak menjawab",
    cls: "chip chipbad",
    hint: "Wings tidak membalas dalam 1,4 detik. Server bisa hidup atau mati — panel tidak tahu.",
  },
  // Wings menjawab dengan error (token, 500, node mati) — sebab lain, kalimat lain.
  refused: {
    word: "tak terjangkau",
    cls: "chip chipbad",
    hint: "Wings menolak permintaan. Periksa koneksi dan token node di halaman Node.",
  },
};

function lifeOf(r: Row): Life {
  if (r.state === "running") return "running";
  if (r.state === "starting" || r.state === "installing") return "starting";
  if (r.state === "crashed") return "crashed";
  if (r.state) return "stopped";
  return r.state_probe === "error" ? "refused" : "silent";
}

const isAlive = (r: Row) => lifeOf(r) === "running" || lifeOf(r) === "starting";
const isBlind = (r: Row) => lifeOf(r) === "silent" || lifeOf(r) === "refused";

const addrOf = (r: Row) => (r.domain && r.public_port ? `${r.domain}:${r.public_port}` : r.allocation);

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  } catch {
    // `fetch` melempar TypeError untuk jaringan mati — "Failed to fetch" tidak
    // menyebut apa yang gagal, dan itu bukan kalimat operator.
    throw new Error("koneksi ke panel terputus");
  }
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `panel menjawab HTTP ${res.status}`);
  return j;
}

const POLL_MS = 5_000;

export default function ServersPage() {
  const { show } = useToast();
  const { confirm, ui: confirmUi } = useConfirmDialog();

  const [rows, setRows] = useState<Row[] | null>(null);
  const [eggs, setEggs] = useState<EggRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [syncedAt, setSyncedAt] = useState<Date | null>(null);
  const [stale, setStale] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const [eggId, setEggId] = useState<number | "">("");
  const [name, setName] = useState("");
  const [memory, setMemory] = useState(1024);
  const [ownerId, setOwnerId] = useState<number | "">("");
  const [nodeId, setNodeId] = useState<number | "">("");
  const [nodes, setNodes] = useState<NodeRow[]>([]);
  const [locations, setLocations] = useState<LocRow[]>([]);
  const [locFilter, setLocFilter] = useState<"all" | number>("all");
  const [geyser, setGeyser] = useState(false);

  // Ref: poll tidak boleh dijidkan ulang tiap eggId berubah, dan menyegarkan
  // daftar tidak boleh menimpa pilihan egg yang sedang dipegang.
  const eggRef = useRef(eggId);
  eggRef.current = eggId;

  const load = useCallback(async () => {
    try {
      const [s, e, me, u, nd, lc] = await Promise.all([
        api<Row[]>("/api/wings/servers"),
        api<EggRow[]>("/api/wings/eggs").catch(() => []),
        api<{ user?: { role?: string } }>("/api/me").catch(() => ({} as { user?: { role?: string } })),
        api<{ users: UserRow[] }>("/api/users").catch(() => ({ users: [] })),
        api<NodeRow[] | { error?: string }>("/api/wings/nodes").catch(() => []),
        api<LocRow[]>("/api/wings/locations").catch(() => []),
      ]);
      setRows(s);
      setError(null);
      setStale(false);
      setSyncedAt(new Date());
      setEggs(Array.isArray(e) ? e : []);
      setUsers(Array.isArray(u.users) ? u.users : []);
      setIsAdmin(me.user?.role === "owner");
      setNodes(Array.isArray(nd) ? nd : []);
      setLocations(Array.isArray(lc) ? lc : []);
      if (eggRef.current === "" && Array.isArray(e) && e.length > 0) setEggId(e[0].id);
    } catch (e) {
      // Daftar yang sudah ada tidak dikosongkan: status basi bertanda waktu
      // lebih berguna daripada layar kosong tanpa penjelasan.
      setError((e as Error).message);
      setStale(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Polling mengikuti DESIGN §Polling: berhenti saat tab tidak terlihat,
  // menyegarkan sekali lalu lanjut saat tab kembali.
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) return;
      timer = setInterval(() => {
        if (document.hidden) return;
        void load();
      }, POLL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const onVis = () => {
      if (document.hidden) stop();
      else {
        void load();
        start();
      }
    };
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);

  // Tutup menu per baris saat klik di luar atau Escape.
  useEffect(() => {
    if (!openMenu) return;
    const close = () => setOpenMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  const power = async (r: Row, action: "start" | "stop" | "restart") => {
    setOpenMenu(null);
    // Hentikan dan mulai ulang memutus pemain: keduanya butuh konfirmasi yang
    // menyebut nama server dan akibatnya.
    if (action !== "start") {
      const verb = action === "stop" ? "Hentikan" : "Mulai ulang";
      const ok = await confirm({
        title: `${verb} ${r.name}?`,
        detail:
          action === "stop"
            ? "Dunia disimpan lalu service berhenti. Pemain yang sedang online terputus."
            : "Service berhenti lalu menyala lagi. Pemain terputus sebentar dan harus masuk ulang.",
        confirmLabel: `${verb} ${r.name}`,
        destructive: true,
      });
      if (!ok) return;
    }
    setBusy(r.uuid);
    try {
      await api("/api/wings/servers", { method: "PATCH", body: JSON.stringify({ uuid: r.uuid, action }) });
      show(`${r.name}: perintah ${action} terkirim`);
      // Beri Wings waktu menerapkan perintah sebelum membaca state lagi.
      window.setTimeout(() => void load(), 1200);
    } catch (e) {
      show(`${r.name}: ${(e as Error).message}`, "err");
    } finally {
      setBusy(null);
    }
  };

  const copyAddr = async (r: Row) => {
    setOpenMenu(null);
    try {
      await copyText(addrOf(r));
      show(`alamat ${r.name} disalin`);
    } catch {
      show("clipboard ditolak peramban", "err");
    }
  };

  const create = async () => {
    if (eggId === "" || !name.trim()) {
      show("egg dan nama wajib", "err");
      return;
    }
    setCreating(true);
    try {
      const r = await api<{ uuid: string; error?: string; allocation_port?: number; public_port?: number | null; domain?: string | null }>(
        "/api/wings/servers",
        {
          method: "POST",
          body: JSON.stringify({
            egg_id: eggId,
            name: name.trim(),
            memory_mb: memory,
            geyser,
            owner_id: ownerId === "" ? null : ownerId,
            node_id: nodeId === "" ? null : nodeId,
          }),
        },
      );
      if (r.error) show(r.error, "err");
      else {
        // Alokasi dihitung node: tampilkan hasilnya supaya admin tahu dapat apa.
        const alamat = r.domain ? `${r.domain} · port ${r.allocation_port}` : `port ${r.allocation_port}`;
        show(geyser ? `server dibuat — ${alamat}, menyiapkan Geyser…` : `server dibuat — ${alamat}`);
        setGeyser(false);
      }
      setName("");
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setCreating(false);
    }
  };

  // Server disaring per lokasi node-nya; server tanpa node tetap tampil di "semua".
  const nodeLoc = new Map(nodes.map((n) => [n.id, n.location_id] as const));
  const all = rows ?? [];
  const visible =
    locFilter === "all"
      ? all
      : all.filter((r) => r.node_id != null && nodeLoc.get(r.node_id) === locFilter);
  const hiddenByFilter = all.length - visible.length;

  const ownerName = (id: number | null) => {
    if (!id) return "";
    const u = users.find((x) => x.id === id);
    return u ? u.username : `#${id}`;
  };

  const alive = visible.filter(isAlive).length;
  const blindCount = visible.filter(isBlind).length;

  const clock = syncedAt
    ? syncedAt.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : null;

  return (
    <>
      <div className="ph">
        <div>
          <h1>Servers</h1>
          <p>Server Docker per node, dikelola Wings. Klik nama untuk konsol, berkas, dan backup.</p>
        </div>
      </div>

      {error ? (
        <ErrorBanner
          message={
            stale && rows
              ? `Gagal menyegarkan daftar (${error}). Yang tampil adalah data terakhir${clock ? ` pukul ${clock}` : ""}.`
              : error
          }
          onRetry={() => void load()}
        />
      ) : null}

      <Panel
        title="Daftar server"
        sub={
          rows === null ? (
            "memuat…"
          ) : (
            <>
              {alive} dari {visible.length} hidup
              {blindCount > 0 ? ` · ${blindCount} tanpa laporan` : ""}
            </>
          )
        }
        right={
          clock ? (
            <span className="srvtools">
              <span className={stale ? "sync stale" : "sync"}>
                <span className="sr-only">{stale ? "Data basi, terakhir" : "Diperbarui pukul"}</span>
                <span aria-hidden="true">{clock}</span>
              </span>
              <button type="button" onClick={() => void load()} aria-label="Segarkan daftar server">
                <Icon name="activity" /> Segarkan
              </button>
            </span>
          ) : null
        }
      >
        {all.length > 0 ? (
          <div className="srvfilter">
            {isAdmin && locations.length > 0 ? (
              <label>
                <span className="sr-only">Saring menurut lokasi node</span>
                <select
                  value={locFilter === "all" ? "all" : locFilter}
                  onChange={(e) => setLocFilter(e.target.value === "all" ? "all" : Number(e.target.value))}
                >
                  <option value="all">semua lokasi</option>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.short}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {hiddenByFilter > 0 ? (
              <span className="mut">{hiddenByFilter} server di luar lokasi ini disembunyikan.</span>
            ) : null}
          </div>
        ) : null}

        {rows === null ? (
          <SkeletonLines rows={5} />
        ) : visible.length === 0 ? (
          <EmptyState
            title={hiddenByFilter > 0 ? "Tidak ada server di lokasi ini" : "Belum ada server"}
            message={
              hiddenByFilter > 0
                ? "Semua server Anda ada di lokasi lain. Pilih semua lokasi untuk melihatnya."
                : isAdmin
                  ? "Buat server pertama dari egg di formulir bawah, atau impor egg di halaman Eggs."
                  : "Pesan paket di halaman Billing untuk memulai."
            }
            action={
              hiddenByFilter > 0 ? (
                <button type="button" onClick={() => setLocFilter("all")}>
                  Tampilkan semua lokasi
                </button>
              ) : isAdmin ? (
                <Link className="btn" href="#buat-server">
                  <Icon name="plus" /> Buat server
                </Link>
              ) : (
                <Link className="btn" href="/billing">
                  <Icon name="cart" /> Buka Billing
                </Link>
              )
            }
          />
        ) : (
          <>
            {blindCount === visible.length && visible.length > 1 ? (
              <p className="blindnote">
                Wings tidak melaporkan keadaan satu server pun. Daftar ini masih memuat konfigurasi
                tersimpan — alamat, alokasi, pemilik — tapi bukan keadaan hidupnya.{" "}
                <Link href="/node">Periksa koneksi node</Link>.
              </p>
            ) : null}

            <ul className="srvlist2">
              {visible.map((r) => {
                const life = lifeOf(r);
                const meta = LIFE[life];
                const isBusy = busy === r.uuid;
                const canPower = r.can_manage && !isBusy;
                return (
                  <li key={r.uuid} className="srvrow" data-life={life}>
                    <div className="nm">
                      <b>
                        <Link href={`/servers/${r.uuid}`}>{r.name}</Link>
                      </b>
                      <span className="meta">
                        {r.egg} · {r.memory_mb} MB · <span className="mono">{r.allocation}</span>
                        {r.public_port ? (
                          <>
                            {" · publik "}
                            <span className="mono">:{r.public_port}</span>
                          </>
                        ) : null}
                        {r.geyser ? " · bedrock" : ""}
                        {nodes.length > 1 ? ` · ${r.node}` : ""}
                        {isAdmin && ownerName(r.owner_id) ? ` · ${ownerName(r.owner_id)}` : ""}
                      </span>
                    </div>

                    <span className={meta.cls} title={meta.hint || undefined}>
                      <span className="dot" aria-hidden="true" />
                      {isBusy ? "mengirim…" : meta.word}
                    </span>

                    <div className="acts">
                      {r.can_manage ? (
                        isBlind(r) ? (
                          // Tanpa laporan keadaan, tombol daya adalah tebakan.
                          // Arahkan ke sebabnya. Saat SEMUA baris buta, catatan di
                          // atas daftar sudah menjelaskannya — enam tombol identik
                          // hanya mengulang kalimat yang sama, jadi turunkan jadi
                          // tautan sampai keadaan berbeda-beda lagi.
                          blindCount === visible.length ? (
                            <Link className="quiet" href="/node">
                              Periksa node
                            </Link>
                          ) : (
                            <Link className="btn" href="/node">
                              Periksa node
                            </Link>
                          )
                        ) : isAlive(r) ? (
                          <button type="button" className="d" disabled={!canPower} onClick={() => void power(r, "stop")}>
                            {isBusy ? "mengirim…" : "Hentikan"}
                          </button>
                        ) : (
                          <button type="button" className="p" disabled={!canPower} onClick={() => void power(r, "start")}>
                            {isBusy ? "mengirim…" : "Hidupkan"}
                          </button>
                        )
                      ) : null}
                      <span className="more">
                        <button
                          type="button"
                          className="iconbtn"
                          aria-haspopup="true"
                          aria-expanded={openMenu === r.uuid}
                          aria-label={`Aksi lain untuk ${r.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenu(openMenu === r.uuid ? null : r.uuid);
                          }}
                        >
                          <Icon name="menu" />
                        </button>
                        {openMenu === r.uuid ? (
                          <div className="menupop" role="menu" onClick={(e) => e.stopPropagation()}>
                            <Link role="menuitem" href={`/servers/${r.uuid}`}>
                              <Icon name="console" /> Konsol
                            </Link>
                            <button type="button" role="menuitem" onClick={() => void copyAddr(r)}>
                              <Icon name="copy" /> Salin alamat
                            </button>
                            {r.can_manage && isAlive(r) ? (
                              <button type="button" role="menuitem" onClick={() => void power(r, "restart")}>
                                <Icon name="activity" /> Mulai ulang
                              </button>
                            ) : null}
                          </div>
                        ) : null}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>

            {blindCount > 0 && blindCount < visible.length ? (
              <p className="blindnote">
                {blindCount} server tanpa laporan Wings. <Link href="/node">Periksa koneksi node</Link>.
              </p>
            ) : null}
          </>
        )}
      </Panel>

      {/* Form buat server = admin saja; klien memesan lewat Billing. Panel ini
          disembunyikan untuk klien, bukan cuma dijelaskan dengan teks. */}
      {isAdmin ? (
        <Panel title="Buat server baru" sub="dari egg Pterodactyl">
          <div id="buat-server" />
          {eggs.length === 0 ? (
            <p className="pad mut">
              Belum ada egg. Impor egg JSON dulu di halaman <Link href="/eggs">Eggs</Link>.
            </p>
          ) : (
            <form
              className="pad"
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <div className="node-form" style={{ display: "grid", gap: 12, maxWidth: 560 }}>
                <label>
                  <span className="hint">Egg</span>
                  <select value={eggId} onChange={(e) => setEggId(Number(e.target.value))} style={{ width: "100%", maxWidth: 360 }}>
                    {(Array.from(new Set(eggs.map((e) => e.nest ?? ""))) as string[]).map((nest) => (
                      <optgroup key={nest || "none"} label={nest || "tanpa nest"}>
                        {eggs
                          .filter((e) => (e.nest ?? "") === nest)
                          .map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.name}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="hint">Nama server</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. survival-2" required />
                </label>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
                  <label>
                    <span className="hint">RAM (MB)</span>
                    <input
                      type="number"
                      min={256}
                      value={memory}
                      onChange={(e) => setMemory(Number(e.target.value))}
                      style={{ width: 110 }}
                    />
                  </label>
                  <p className="hint" style={{ margin: 0, maxWidth: "40ch" }}>
                    Port diambil otomatis dari kolam alokasi node. Atur kolamnya di halaman{" "}
                    <Link href="/node">Node</Link>.
                  </p>
                </div>
                {nodes.length > 1 ? (
                  <label>
                    <span className="hint">Node (mesin)</span>
                    <select
                      value={nodeId}
                      onChange={(e) => setNodeId(e.target.value === "" ? "" : Number(e.target.value))}
                      style={{ width: "100%", maxWidth: 360 }}
                    >
                      <option value="">— node pertama —</option>
                      {nodes.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name} ({n.fqdn})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <label>
                  <span className="hint">Pemilik (klien)</span>
                  <select
                    value={ownerId}
                    onChange={(e) => setOwnerId(e.target.value === "" ? "" : Number(e.target.value))}
                    style={{ width: "100%", maxWidth: 360 }}
                  >
                    <option value="">— milik admin (tidak tampil ke klien) —</option>
                    {users
                      .filter((u) => u.role !== "owner")
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.username})
                        </option>
                      ))}
                  </select>
                </label>
                <label className="srv-geyser">
                  <input type="checkbox" checked={geyser} onChange={(e) => setGeyser(e.target.checked)} />
                  <span>
                    <b>Bedrock (Geyser + Floodgate)</b>
                    <span className="hint" style={{ display: "block", margin: 0 }}>
                      Panel menulis config.yml Geyser sebelum boot pertama, lalu memasang plugin/mod-nya.
                      Hanya untuk egg Java (Paper/Spigot/Fabric/…).
                    </span>
                  </span>
                </label>
                <div>
                  <button type="submit" className="p" disabled={creating}>
                    {creating ? "membuat…" : "Buat server"}
                  </button>
                </div>
              </div>
            </form>
          )}
        </Panel>
      ) : null}

      {confirmUi}
    </>
  );
}
