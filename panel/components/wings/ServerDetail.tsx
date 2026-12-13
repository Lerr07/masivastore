"use client";

// Detail server Wings: tab Konsol | Files | Backup | Startup | Bahaya.

import { useCallback, useEffect, useState } from "react";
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
import { SkeletonLines } from "@/components/ui/States";

type EggVar = { env_variable: string; default_value?: string; description?: string; user_viewable?: boolean; user_editable?: boolean };
type Egg = { name: string; docker_images?: Record<string, string>; startup?: string; variables?: EggVar[] };
type Srv = {
  uuid: string;
  name: string;
  description: string | null;
  egg: Egg;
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
};

const TABS = ["Konsol", "Pemain", "Files", "Backup", "Jadwal", "Users", "Mods", "Versi", "Startup", "Setting", "Activity", "Bahaya"] as const;
type Tab = (typeof TABS)[number];
const ADMIN_TABS: ReadonlySet<string> = new Set(["Startup", "Bahaya"]);

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

export function ServerDetail({ uuid }: { uuid: string }) {
  const router = useRouter();
  const { show } = useToast();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Konsol");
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
  const [domain, setDomain] = useState("");
  const [env, setEnv] = useState<Record<string, string>>({});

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
      setStartup(s.startup ?? s.egg.startup ?? "");
      setDomain(s.domain ?? "");
      setEnv(s.env ?? {});
    } catch (e) {
      setError((e as Error).message);
    }
  }, [uuid]);

  useEffect(() => {
    void load();
  }, [load]);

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
      await api(`/api/wings/server`, {
        method: "PATCH",
        body: JSON.stringify({ uuid, name, image, memory_mb: memory, disk_mb: disk, cpu_percent: cpu, domain: domain.trim() || null, startup, env }),
      });
      show("tersimpan — berlaku pada start berikutnya");
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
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
  // Muat pertama: kerangka halaman, bukan satu baris "memuat…" di kiri atas.
  if (!srv) {
    return (
      <>
        <div className="ph">
          <div>
            <div className="skel" style={{ width: 120, height: 10, marginBottom: 10 }} />
            <div className="skel" style={{ width: 210, height: 20, marginBottom: 8 }} />
            <div className="skel" style={{ width: 260, height: 11 }} />
          </div>
        </div>
        <div className="tabs" style={{ marginBottom: 12 }}>
          {TABS.slice(0, 6).map((t) => (
            <div key={t} className="skel" style={{ width: 62, height: 28, borderRadius: 8 }} />
          ))}
        </div>
        <div className="panel">
          <SkeletonLines rows={5} />
        </div>
      </>
    );
  }

  const images = Object.values(srv.egg.docker_images ?? {});
  const vars = srv.egg.variables ?? [];
  const canShare = srv.can_write;
  const tabs = TABS.filter(
    (t) => (srv.kind !== null || t !== "Mods") && (srv.can_manage || !ADMIN_TABS.has(t)),
  );

  return (
    <>
      <div className="ph">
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

      <div className="tabs" role="tablist" style={{ marginBottom: 12 }}>
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? "on" : ""}
            onClick={() => setTab(t)}
          >
            {t === "Mods" ? (srv.kind === "plugin" ? "Plugins" : "Mods") : t}
          </button>
        ))}
      </div>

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
            image={srv.image}
            images={images}
            canManage={srv.can_manage}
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
              {/* Datalist, bukan <select>: image di luar daftar egg (mis. yolks
                  java_21 khusus) harus bisa diketik, bukan hanya dipilih. */}
              <span className="hint">Docker image</span>
              <input
                list="startup-images"
                value={image}
                onChange={(e) => setImage(e.target.value.trim())}
                className="mono"
                style={{ width: "100%", maxWidth: 320 }}
              />
              <datalist id="startup-images">
                {[...new Set([image, ...images])].filter(Boolean).map((img) => (
                  <option key={img} value={img} />
                ))}
              </datalist>
            </label>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <label>
                <span className="hint">RAM (MB)</span>
                <input type="number" min={64} value={memory} onChange={(e) => setMemory(Number(e.target.value))} style={{ width: 110 }} />
              </label>
              <label>
                <span className="hint">Disk (MB, 0 = bebas)</span>
                <input type="number" min={0} value={disk} onChange={(e) => setDisk(Number(e.target.value))} style={{ width: 150 }} />
              </label>
              <label>
                <span className="hint">CPU % (0 = bebas)</span>
                <input type="number" min={0} value={cpu} onChange={(e) => setCpu(Number(e.target.value))} style={{ width: 120 }} />
              </label>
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
                  Port dan padanan NAT diatur di tab <Link href="/node">Node</Link>, bukan per server.
                </p>
              </div>
            </div>
            <label>
              <span className="hint">Subdomain (kosongkan untuk hanya host:port)</span>
              <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="survival" className="mono" />
            </label>
            <label>
              <span className="hint">Startup command (template egg)</span>
              <input value={startup} onChange={(e) => setStartup(e.target.value)} className="mono" />
            </label>
            {vars.length > 0 ? (
              <div>
                <span className="hint" style={{ display: "block", marginBottom: 6 }}>
                  Variabel egg
                </span>
                <div style={{ display: "grid", gap: 8 }}>
                  {vars.map((v) => (
                    <label key={v.env_variable}>
                      <span className="hint">
                        {v.env_variable}
                        {v.description ? ` — ${v.description}` : ""}
                      </span>
                      <input
                        value={env[v.env_variable] ?? v.default_value ?? ""}
                        onChange={(e) => setEnv((prev) => ({ ...prev, [v.env_variable]: e.target.value }))}
                      />
                    </label>
                  ))}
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
      ) : null}
    </>
  );
}
