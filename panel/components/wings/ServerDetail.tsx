"use client";

// Detail server Wings: tab Konsol | Files | Backup | Startup | Bahaya.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/providers/ToastProvider";
import { WingsConsole } from "./WingsConsole";
import { FileManager } from "./FileManager";
import { BackupPanel } from "./BackupPanel";
import { ModsPanel } from "./ModsPanel";
import { PropertyPanel } from "./PropertyPanel";
import { VersionPanel } from "./VersionPanel";
import { SchedulesPanel } from "./SchedulesPanel";
import { ActivityPanel } from "./ActivityPanel";
import { UsersPanel } from "./UsersPanel";
import { PlayersPanel } from "./PlayersPanel";
import { SftpPanel } from "./SftpPanel";
import { NetworkPanel } from "./NetworkPanel";
import { GeyserPanel } from "./GeyserPanel";
import { DatabasePanel } from "./DatabasePanel";
import { ApiPanel } from "./ApiPanel";
import { ProvisionBar } from "./ProvisionBar";
import { Icon } from "@/components/shell/Icon";

type EggVar = { env_variable: string; default_value?: string; description?: string; user_viewable?: boolean; user_editable?: boolean };
type Egg = { name: string; docker_images?: Record<string, string>; startup?: string; variables?: EggVar[] };
type Srv = {
  uuid: string;
  name: string;
  description: string | null;
  egg: { id: number; uuid: string; name: string; json: Egg; nest_id: number | null };
  image: string;
  startup: string | null;
  memory_mb: number;
  disk_mb: number;
  cpu_percent: number;
  allocation_ip: string;
  allocation_port: number;
  public_port: number | null;
  node_id: number | null;
  node: string;
  hostname: string | null;
  address: string;
  domain: string | null;
  owner_id: number | null;
  can_manage: boolean;
  can_write: boolean;
  env: Record<string, string>;
  status: string | null;
  kind: "plugin" | "mod" | null;
  software: string;
  mc_version: string;
  /** Kunci env yang menyimpan versi MC (mis. MINECRAFT_VERSION). */
  version_key?: string;
};

// Menu server = sidebar (bukan strip tab mendatar): 15 tujuan tidak muat di
// satu baris, dan yang terpotong selalu yang paling kanan. Dikelompokkan per
// tugas supaya mata menemukan "Files" tanpa membaca semua label.
const NAV: Array<{ group: string; items: Array<{ id: Tab; icon: string; label?: string }> }> = [
  { group: "", items: [{ id: "Konsol", icon: "console" }, { id: "Pemain", icon: "players" }] },
  { group: "Berkas", items: [{ id: "Files", icon: "files" }, { id: "SFTP", icon: "sftp" }, { id: "Backup", icon: "backups" }, { id: "Mods", icon: "mods" }] },
  { group: "Jaringan", items: [{ id: "Jaringan", icon: "network" }, { id: "Bedrock", icon: "bedrock" }] },
  { group: "Data", items: [{ id: "Database", icon: "database" }, { id: "API", icon: "api" }] },
  { group: "Kelola", items: [{ id: "Versi", icon: "version" }, { id: "Startup", icon: "startup" }, { id: "Jadwal", icon: "schedule" }, { id: "Users", icon: "user" }, { id: "Setting", icon: "settings" }, { id: "Activity", icon: "activity" }] },
  { group: "", items: [{ id: "Bahaya", icon: "danger" }] },
];
const TABS = NAV.flatMap((g) => g.items.map((i) => i.id));
type Tab = "Konsol" | "Pemain" | "Files" | "SFTP" | "Jaringan" | "Bedrock" | "Backup" | "Jadwal" | "Users" | "Mods" | "Versi" | "Startup" | "Setting" | "Activity" | "Database" | "API" | "Bahaya";
const ADMIN_TABS: ReadonlySet<string> = new Set(["Bahaya"]);
const NAV_KEY = "mc-server-nav";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

export function ServerDetail({ uuid }: { uuid: string }) {
  const router = useRouter();
  const { show } = useToast();
  const [tab, setTab] = useState<Tab>("Konsol");
  // Sidebar terbuka di layar lebar, rail ikon di layar sedang, tertutup di ponsel.
  const [navOpen, setNavOpen] = useState(true);
  const [srv, setSrv] = useState<Srv | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // form startup
  const [name, setName] = useState("");
  const [image, setImage] = useState("");
  const [memory, setMemory] = useState(1024);
  const [disk, setDisk] = useState(0);
  const [cpu, setCpu] = useState(0);
  const [port, setPort] = useState(0);
  const [publicPort, setPublicPort] = useState<number | "">("");
  const [startup, setStartup] = useState("");
  const startup0 = useRef("");
  const [domain, setDomain] = useState("");
  const [env, setEnv] = useState<Record<string, string>>({});

  // migrasi node (owner): daftar node tujuan + pilihan
  const [nodes, setNodes] = useState<{ id: number; name: string }[]>([]);
  const [moveTo, setMoveTo] = useState<number | "">("");
  const [migrateJob, setMigrateJob] = useState<{ job: number; phase: string; pct: number } | null>(null);

  const load = useCallback(async () => {
    try {
      const s = await api<Srv>(`/api/wings/server?uuid=${encodeURIComponent(uuid)}`);
      setSrv(s);
      setName(s.name);
      setImage(s.image);
      setMemory(s.memory_mb);
      setDisk(s.disk_mb);
      setCpu(s.cpu_percent);
      setPort(s.allocation_port);
      setPublicPort(s.public_port ?? "");
      const su = s.startup ?? s.egg.json?.startup ?? "";
      setStartup(su);
      startup0.current = su;
      setDomain(s.domain ?? "");
      setEnv(s.env ?? {});
    } catch (e) {
      setError((e as Error).message);
    }
  }, [uuid]);

  useEffect(() => {
    void load();
  }, [load]);

  // Preferensi sidebar bertahan antar-kunjungan; layar sempit mulai dari rail.
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(NAV_KEY);
    } catch {
      saved = null;
    }
    // Laci tidak pernah auto-terbuka di ponsel: preferensi "terbuka" dari
    // desktop akan menutupi halaman setiap kali dimuat di layar sempit.
    setNavOpen(saved === null ? window.innerWidth >= 1280 : saved === "1" && window.innerWidth > 860);
  }, []);

  // Esc menutup laci ponsel. Kunci gulir halaman dikerjakan CSS
  // (html:has(.sd:not(.rail))), jadi tidak ada state JS yang bisa tertinggal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && window.matchMedia("(max-width: 860px)").matches) setNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggleNav = () =>
    setNavOpen((v) => {
      const n = !v;
      try {
        localStorage.setItem(NAV_KEY, n ? "1" : "0");
      } catch {
        /* penyimpanan diblokir — status tetap hidup di sesi ini */
      }
      return n;
    });

  // Daftar node hanya untuk owner (endpoint-nya menolak non-owner).
  useEffect(() => {
    if (!srv?.can_manage) return;
    void api<{ id: number; name: string }[]>(`/api/wings/nodes`)
      .then(setNodes)
      .catch(() => setNodes([]));
  }, [srv?.can_manage]);

  // Migrasi jalan sebagai job latar; UI menanyakan progres tiap 3 detik.
  useEffect(() => {
    const job = migrateJob?.job;
    if (!job) return;
    let alive = true;
    const tick = async () => {
      try {
        const j = await api<{ phase: string | null; pct: number; status: string; error: string | null }>(
          `/api/wings/servers/migrate?job=${job}`,
        );
        if (!alive) return;
        setMigrateJob({ job, phase: j.phase ?? "", pct: j.pct });
        if (j.status !== "running") {
          setBusy(false);
          if (j.status === "failed") {
            show(j.error ?? "migrasi gagal", "err");
          } else {
            show("migrasi selesai");
            setMoveTo("");
            void load();
          }
          setMigrateJob(null);
          return;
        }
      } catch (e) {
        if (alive) {
          show((e as Error).message, "err");
          setBusy(false);
          setMigrateJob(null);
        }
        return;
      }
      setTimeout(() => void tick(), 3000);
    };
    void tick();
    return () => {
      alive = false;
    };
  }, [migrateJob?.job, load, show]);

  const power = async (action: string) => {
    setBusy(true);
    try {
      await api(`/api/wings/servers`, { method: "PATCH", body: JSON.stringify({ uuid, action }) });
      show(`perintah ${action} terkirim`);
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const saveStartup = async () => {
    setBusy(true);
    try {
      // Klien hanya mengirim startup + env; kunci versi dibuang karena milik
      // tab Versi (yang juga menjalankan ulang install script). Admin kirim semua.
      // Startup hanya dikirim bila benar-benar diubah: server lama ber-startup
      // NULL (ikut template egg) dan simpan apa pun tak boleh mengunci template.
      const payload: Record<string, unknown> = startup !== startup0.current ? { uuid, startup } : { uuid };
      if (canManage) {
        Object.assign(payload, {
          name,
          image,
          memory_mb: memory,
          disk_mb: disk,
          cpu_percent: cpu,
          domain: domain.trim() || null,
          env,
        });
      } else {
        const rest: Record<string, string> = { ...env };
        delete rest[vKey];
        payload.env = rest;
        // Versi Java = image egg; klien boleh ganti. Kirim hanya bila berubah
        // supaya image lama di luar egg tidak ditolak validasi.
        if (image && image !== srv?.image) payload.image = image;
      }
      await api(`/api/wings/server`, { method: "PATCH", body: JSON.stringify(payload) });
      show("tersimpan — berlaku pada start berikutnya");
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const migrate = async () => {
    if (!moveTo) return;
    const to = nodes.find((n) => n.id === moveTo)?.name ?? `node ${moveTo}`;
    if (!confirm(`Pindahkan ${srv?.name} ke ${to}? Server dimatikan, volume disalin, lalu container lama dihapus.`))
      return;
    setBusy(true);
    setMigrateJob({ job: 0, phase: "mengantre…", pct: 0 });
    try {
      const r = await api<{ job: number }>(`/api/wings/servers/migrate`, {
        method: "POST",
        body: JSON.stringify({ uuid, node_id: moveTo }),
      });
      setMigrateJob({ job: r.job, phase: "mengantre…", pct: 0 });
    } catch (e) {
      setMigrateJob(null);
      show((e as Error).message, "err");
      setBusy(false);
    }
  };

  const remove = async () => {    if (!confirm(`Hapus server ${srv?.name}? Container & volume ikut terhapus.`)) return;
    setBusy(true);
    try {
      await api(`/api/wings/servers?uuid=${encodeURIComponent(uuid)}`, { method: "DELETE" });
      show("server dihapus");
      router.push("/servers");
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <p className="pad mut" style={{ color: "var(--bad)" }}>
        {error}
      </p>
    );
  }
  if (!srv) return <p className="pad mut">memuat…</p>;

  // Label versi Java ada di dalam JSON egg ({"Java 21": "ghcr.io/pterodactyl/yolks:java_21"}),
  // jadi admin memilih "Java 21" bukan nama image mentah.
  const imageEntries = Object.entries(srv.egg.json?.docker_images ?? {});
  const vars = srv.egg.json?.variables ?? [];
  const canShare = srv.can_write;
  // can_manage = admin: hanya admin boleh menyentuh resource, port, subdomain,
  // dan versi Java. Klien tetap bisa mengubah startup command & env egg,
  // kecuali kunci versi (itu milik tab Versi).
  const canManage = srv.can_manage;
  const vKey = srv.version_key ?? "MINECRAFT_VERSION";
  const nav = NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => (srv.kind !== null || i.id !== "Mods") && (srv.can_manage || !ADMIN_TABS.has(i.id))),
  })).filter((g) => g.items.length > 0);
  const labelOf = (id: Tab) => (id === "Mods" ? (srv.kind === "plugin" ? "Plugins" : "Mods") : id);

  return (
    <div className={`sd${navOpen ? "" : " rail"}`}>
      <aside className="sd-nav" aria-label="Navigasi server">
        <div className="sd-nav-top">
          <button
            type="button"
            className="sd-burger"
            aria-expanded={navOpen}
            aria-controls="sd-nav-list"
            title={navOpen ? "Tutup navigasi" : "Buka navigasi"}
            onClick={toggleNav}
          >
            <Icon name="menu" />
            <span className="sr-only">{navOpen ? "Tutup navigasi server" : "Buka navigasi server"}</span>
          </button>
          <span className="sd-nav-title">{navOpen ? "Menu" : ""}</span>
        </div>
        <nav id="sd-nav-list" className="sd-nav-list" role="tablist" aria-orientation="vertical" aria-label="Menu server">
          {nav.map((g, gi) => (
            <div className="sd-nav-group" key={g.group || `g${gi}`}>
              {g.group && navOpen ? <span className="sd-nav-lbl">{g.group}</span> : g.group ? <span className="sd-nav-sep" aria-hidden="true" /> : null}
              {g.items.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  role="tab"
                  id={`sd-tab-${it.id}`}
                  aria-selected={tab === it.id}
                  aria-controls="sd-panel"
                  className={`sd-item${tab === it.id ? " on" : ""}`}
                  title={navOpen ? undefined : labelOf(it.id)}
                  onClick={() => {
                    setTab(it.id);
                    // Di ponsel sidebar = laci di atas konten; pilih tujuan lalu tutup.
                    if (window.innerWidth <= 860) setNavOpen(false);
                  }}
                >
                  <span className="ico">
                    <Icon name={it.icon} />
                  </span>
                  {navOpen ? <span className="sd-item-l">{labelOf(it.id)}</span> : null}
                  {!navOpen ? <span className="sr-only">{labelOf(it.id)}</span> : null}
                </button>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <div className="sd-scrim" aria-hidden="true" onClick={() => setNavOpen(false)} />
      <div className="sd-main" id="sd-panel" role="tabpanel" aria-labelledby={`sd-tab-${tab}`}>
      <div className="ph">
        <button
          type="button"
          className="sd-mob"
          aria-expanded={navOpen}
          aria-controls="sd-nav-list"
          onClick={toggleNav}
        >
          <Icon name="menu" />
          <span className="sr-only">Menu server</span>
        </button>
        <div>
          <p className="mut" style={{ margin: 0 }}>
            <Link href="/servers">Servers</Link> / {srv.name}
          </p>
          <h1>{srv.name}</h1>
          <p>
            <span className="mono">{srv.address}</span>
            {` · node ${srv.node ?? "—"}`}
          </p>
        </div>
        <div className="act btns">
          <button type="button" disabled={busy} onClick={() => void power("start")}>
            Start
          </button>
          <button type="button" disabled={busy} onClick={() => void power("restart")}>
            Restart
          </button>
          <button type="button" disabled={busy} onClick={() => void power("stop")}>
            Stop
          </button>
          <button type="button" className="d" disabled={busy} onClick={() => void power("kill")}>
            Kill
          </button>
        </div>
      </div>

      <ProvisionBar uuid={uuid} name={srv.name} canWrite={canShare} onRunning={() => void load()} />

      {tab === "Konsol" ? (
        <WingsConsole
          uuid={uuid}
          name={srv.name}
          address={srv.address}
          memoryMb={srv.memory_mb}
          diskMb={srv.disk_mb}
        />
      ) : null}
      {tab === "Pemain" ? <PlayersPanel uuid={uuid} /> : null}
      {tab === "Files" ? <FileManager uuid={uuid} /> : null}
      {tab === "SFTP" ? <SftpPanel uuid={uuid} /> : null}
      {tab === "Jaringan" ? <NetworkPanel uuid={uuid} address={srv.address} /> : null}
      {tab === "Bedrock" ? <GeyserPanel uuid={uuid} /> : null}
      {tab === "Database" ? <DatabasePanel uuid={uuid} /> : null}
      {tab === "API" ? <ApiPanel uuid={uuid} /> : null}
      {tab === "Backup" ? (
        <div className="panel">
          <BackupPanel uuid={uuid} canRestore={srv.can_manage} />
        </div>
      ) : null}

      {tab === "Mods" ? <ModsPanel uuid={uuid} kind={srv.kind} /> : null}

      {tab === "Setting" ? (
        <div className="panel">
          <PropertyPanel uuid={uuid} canWrite={canShare} />
        </div>
      ) : null}

      {tab === "Versi" ? (
        <div className="panel">
          <VersionPanel
              uuid={uuid}
              software={srv.software}
              current={srv.mc_version}
              images={imageEntries.map(([, img]) => img)}
              image={srv.image}
              canManage={canManage}
            />
        </div>
      ) : null}

      {tab === "Jadwal" ? (
        <div className="panel">
          <SchedulesPanel uuid={uuid} />
        </div>
      ) : null}

      {tab === "Activity" ? (
        <div className="panel">
          <ActivityPanel uuid={uuid} />
        </div>
      ) : null}

      {tab === "Users" ? (
        <div className="panel">
          {/* Sub-user + ganti nama server: keduanya wewenang pemilik server. */}
          <UsersPanel uuid={uuid} canShare={canShare} currentName={srv.name} />
        </div>
      ) : null}

      {tab === "Startup" ? (
        <div className="panel pad">
          <div className="node-form" style={{ display: "grid", gap: 14, maxWidth: 640 }}>
            <label>
              <span className="hint">Nama</span>
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              <span className="hint">Versi Java</span>
              <select value={image} onChange={(e) => setImage(e.target.value)} style={{ width: "100%", maxWidth: 360 }}>
                {imageEntries.map(([label, img]) => (
                  <option key={img} value={img}>
                    {label} — {img}
                  </option>
                ))}
                {imageEntries.every(([, img]) => img !== image) ? <option value={image}>{image} (di luar egg)</option> : null}
              </select>
              <span className="hint">
                Versi Java ikut label egg (Java 8/11/17/21/25). Berlaku setelah server di-start ulang.
                Versi Minecraft diatur di tab Versi.
              </span>
            </label>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <label>
                <span className="hint">RAM (MB)</span>
                {canManage ? (
                  <input type="number" min={64} value={memory} onChange={(e) => setMemory(Number(e.target.value))} style={{ width: 110 }} />
                ) : (
                  <span className="mono">{srv.memory_mb} MB</span>
                )}
              </label>
              <label>
                <span className="hint">Disk (MB, 0 = bebas)</span>
                {canManage ? (
                  <input type="number" min={0} value={disk} onChange={(e) => setDisk(Number(e.target.value))} style={{ width: 150 }} />
                ) : (
                  <span className="mono">{srv.disk_mb ? `${srv.disk_mb} MB` : "bebas"}</span>
                )}
              </label>
              <label>
                <span className="hint">CPU % (0 = bebas)</span>
                {canManage ? (
                  <input type="number" min={0} value={cpu} onChange={(e) => setCpu(Number(e.target.value))} style={{ width: 120 }} />
                ) : (
                  <span className="mono">{srv.cpu_percent ? `${srv.cpu_percent}%` : "bebas"}</span>
                )}
              </label>
              {canManage ? (
                <div>
                  <span className="hint" style={{ display: "block", marginBottom: 4 }}>
                    Port (dari kolam alokasi node)
                  </span>
                  <span className="mono">
                    bind :{srv.allocation_port}
                    {srv.public_port && srv.public_port !== srv.allocation_port
                      ? ` · publik :${srv.public_port} (NAT)`
                      : " · tanpa NAT"}
                  </span>
                  <p className="hint" style={{ margin: "4px 0 0" }}>
                    Port utama & port tambahan diatur di tab Jaringan; padanan NAT di kolam node.
                  </p>
                </div>
              ) : null}
            </div>
            {canManage ? (
              <>
                <label>
                  <span className="hint">
                    Subdomain — kosongkan untuk memakai host node{" "}
                    {(() => {
                      const h = srv.hostname ?? srv.address.split(":")[0];
                      return h && h !== "0.0.0.0" ? <span className="mono">({h})</span> : "(host publik node belum diisi di tab Node)";
                    })()}
                  </span>
                  <input
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="kosong = host node"
                    className="mono"
                  />
                </label>
                <label>
                  <span className="hint">
                    Versi Minecraft <span className="mut">(diatur di tab Versi)</span>
                  </span>
                  <span className="mono">{srv.mc_version || "—"}</span>
                </label>
              </>
            ) : null}
            <label>
              <span className="hint">Startup command (template egg)</span>
              {canManage ? (
                <input value={startup} onChange={(e) => setStartup(e.target.value)} className="mono" />
              ) : (
                <span className="mono">{startup || "—"}</span>
              )}
            </label>
            {vars.length > 0 ? (
              <div>
                <span className="hint" style={{ display: "block", marginBottom: 6 }}>
                  Variabel egg{canManage ? "" : " — kunci versi diatur di tab Versi"}
                </span>
                <div style={{ display: "grid", gap: 8 }}>
                  {vars.map((v) => {
                    // Klien tidak boleh menggeser versi dari sini: nilai versi
                    // hanya berubah lewat tab Versi (yang juga menjalankan ulang
                    // install script).
                    const locked = !canManage && v.env_variable === vKey;
                    return (
                      <label key={v.env_variable}>
                        <span className="hint">
                          {v.env_variable}
                          {v.description ? ` — ${v.description}` : ""}
                          {locked ? " (diatur di tab Versi)" : ""}
                        </span>
                        {locked ? (
                          <span className="mono">{env[v.env_variable] ?? v.default_value ?? "—"}</span>
                        ) : (
                          <input
                            value={env[v.env_variable] ?? v.default_value ?? ""}
                            onChange={(e) => setEnv((prev) => ({ ...prev, [v.env_variable]: e.target.value }))}
                            readOnly={!canManage && v.user_editable === false}
                          />
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}
            <div>
              <button type="button" className="p" disabled={busy} onClick={() => void saveStartup()}>
                Simpan perubahan
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {tab === "Bahaya" ? (
        <>
        <div className="panel pad" style={{ marginBottom: 14 }}>
          <h2>Pindah node</h2>
          <p className="mut">
            Server <b>{srv.name}</b> sekarang di <b>{srv.node}</b>. Migrasi mematikan server, menyalin seluruh
            volume (world, plugin/mods, config) ke node tujuan, mengambil satu port dari kolam node itu, lalu
            menghapus container di node asal. Backup tar tidak ikut pindah.
            {srv.public_port ? ` Port publik NAT :${srv.public_port} akan diganti port node tujuan.` : ""}
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            <label>
              <span className="hint" style={{ display: "block", marginBottom: 4 }}>
                Node tujuan
              </span>
              <select
                value={moveTo}
                onChange={(e) => setMoveTo(e.target.value ? Number(e.target.value) : "")}
                style={{ minWidth: 220 }}
              >
                <option value="">— pilih node —</option>
                {nodes
                  .filter((n) => n.id !== srv.node_id)
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
              </select>
            </label>
            <button type="button" className="p" disabled={busy || !moveTo} onClick={() => void migrate()}>
              Mulai migrasi
            </button>
          </div>
          {migrateJob ? (
            <div style={{ marginTop: 10 }}>
              <p className="hint" style={{ margin: "0 0 4px" }}>
                {migrateJob.phase} ({migrateJob.pct}%) — biarkan tab ini terbuka; proses tetap jalan di server.
              </p>
              <div style={{ height: 6, background: "var(--border)", borderRadius: 3, overflow: "hidden" }}>
                <div style={{ width: `${migrateJob.pct}%`, height: "100%", background: "var(--accent)" }} />
              </div>
            </div>
          ) : null}
          {nodes.length > 0 && nodes.filter((n) => n.id !== srv.node_id).length === 0 ? (
            <p className="hint">Belum ada node lain — tambahkan di halaman Node.</p>
          ) : null}
        </div>

        <div className="panel pad">
          <h2>Hapus server</h2>
          <p className="mut">
            Container, volume, dan catatan server <b>{srv.name}</b> di panel ikut terhapus. Backup tar di node
            (tab Backup) tidak ikut terhapus.
          </p>
          <button type="button" className="d" disabled={busy} onClick={() => void remove()}>
            Hapus server permanen
          </button>
        </div>
        </>
      ) : null}
      </div>
    </div>
  );
}
