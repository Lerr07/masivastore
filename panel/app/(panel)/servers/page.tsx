"use client";

// Daftar server Wings + form buat server dari egg.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/providers/ToastProvider";
import { Icon } from "@/components/shell/Icon";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorBanner, SkeletonLines } from "@/components/ui/States";

type Row = {
  uuid: string;
  name: string;
  egg: string;
  image: string;
  memory_mb: number;
  allocation: string;
  public_port: number | null;
  state: string | null;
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

const chipFor = (state: string | null) =>
  state === "running"
    ? "chip chipok"
    : state === "starting" || state === "installing"
      ? "chip chipp"
      : state === "crashed"
        ? "chip chipbad"
        : "chip";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

export default function ServersPage() {
  const { show } = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [eggs, setEggs] = useState<EggRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [eggId, setEggId] = useState<number | "">("");
  const [name, setName] = useState("");
  const [memory, setMemory] = useState(1024);
  const [port, setPort] = useState("");
  const [publicPort, setPublicPort] = useState("");
  const [ownerId, setOwnerId] = useState<number | "">("");
  const [nodeId, setNodeId] = useState<number | "">("");
  const [nodes, setNodes] = useState<NodeRow[]>([]);
  const [locations, setLocations] = useState<LocRow[]>([]);
  const [locFilter, setLocFilter] = useState<"all" | number>("all");
  const [geyser, setGeyser] = useState(false);

  const load = useCallback(async () => {
    setError(null);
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
      setEggs(Array.isArray(e) ? e : []);
      setUsers(Array.isArray(u.users) ? u.users : []);
      setIsAdmin(me.user?.role === "owner");
      setNodes(Array.isArray(nd) ? nd : []);
      setLocations(Array.isArray(lc) ? lc : []);
      if (eggId === "" && Array.isArray(e) && e.length > 0) setEggId(e[0].id);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [eggId]);

  useEffect(() => {
    void load();
  }, [load]);

  const power = async (uuid: string, action: string) => {
    setBusy(uuid);
    try {
      await api("/api/wings/servers", { method: "PATCH", body: JSON.stringify({ uuid, action }) });
      show(`perintah ${action} terkirim`);
      setTimeout(() => void load(), 1200);
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(null);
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
  const visible =
    locFilter === "all"
      ? (rows ?? [])
      : (rows ?? []).filter((r) => r.node_id != null && nodeLoc.get(r.node_id) === locFilter);
  const ownerName = (id: number | null) => {
    if (!id) return "";
    const u = users.find((x) => x.id === id);
    return u ? u.username : `#${id}`;
  };

  return (
    <>
      <div className="ph">
        <div>
          <h1>Servers</h1>
          <p>Server Docker di node ini, dikelola Wings. Klik nama untuk konsol, files, backup.</p>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      <Panel title="Daftar server" sub={rows ? `${visible.length} server` : "memuat…"}>
        {isAdmin && locations.length > 0 ? (
          <div className="pad" style={{ paddingBottom: 0 }}>
            <label>
              <span className="hint">Lokasi</span>{" "}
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
          </div>
        ) : null}
        {rows === null ? (
          <SkeletonLines rows={5} />
        ) : visible.length === 0 ? (
          <EmptyState
            title="Belum ada server"
            message={
              isAdmin
                ? "Buat server pertama dari egg di formulir bawah."
                : "Pesan paket di halaman Billing untuk memulai."
            }
          />
        ) : (
          <div className="list">
            {visible.map((r) => (
              <div key={r.uuid} className="row">
                <span className={`dot ${r.state === "running" ? "doton" : "dot"}`} />
                <div className="nm">
                  <b>
                    <Link href={`/servers/${r.uuid}`}>{r.name}</Link>
                  </b>
                  <span>
                    {r.egg} · {r.memory_mb} MB · {r.allocation}
                    {r.public_port ? ` · publik :${r.public_port}` : ""}
                    {r.provision_status && r.provision_status !== "running"
                      ? ` · ${r.provision_status}`
                      : r.install_status
                        ? ` · ${r.install_status}`
                        : ""}
                    {r.geyser ? " · bedrock" : ""}
                    {r.hostname ? ` · ${r.hostname}` : ""}
                    {nodes.length > 1 ? ` · node ${r.node}` : ""}
                    {isAdmin && ownerName(r.owner_id) ? ` · pemilik: ${ownerName(r.owner_id)}` : ""}
                  </span>
                </div>
                <span className={chipFor(r.state)}>{r.state ?? "tak diketahui"}</span>
                <div className="btns">
                  <Link href={`/servers/${r.uuid}`} style={{ textDecoration: "none" }}>
                    <Icon name="mods" /> Kelola
                  </Link>
                  <button type="button" disabled={busy === r.uuid} onClick={() => void power(r.uuid, "start")}>
                    Start
                  </button>
                  <button type="button" disabled={busy === r.uuid} onClick={() => void power(r.uuid, "stop")}>
                    Stop
                  </button>
                  <button type="button" disabled={busy === r.uuid} onClick={() => void power(r.uuid, "restart")}>
                    Restart
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {/* Form buat server = admin saja; klien memesan lewat Billing. Panel ini
          disembunyikan untuk klien, bukan cuma dijelaskan dengan teks. */}
      {isAdmin ? (
        <Panel title="Buat server baru" sub="dari egg Pterodactyl">
          {eggs.length === 0 ? (
            <p className="pad mut">
              Belum ada egg. Impor egg JSON dulu di halaman <Link href="/eggs">Eggs</Link>.
            </p>
          ) : (
          <div className="pad">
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
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. survival-2" />
              </label>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <label>
                  <span className="hint">RAM (MB)</span>
                  <input type="number" min={256} value={memory} onChange={(e) => setMemory(Number(e.target.value))} style={{ width: 110 }} />
                </label>
                <div style={{ alignSelf: "end", paddingBottom: 6 }}>
                  <span className="hint">
                    Port + port publik diambil otomatis dari kolam alokasi node (atur di tab{" "}
                    <Link href="/node">Node</Link>)
                  </span>
                </div>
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
                    Panel menulis config.yml Geyser sebelum boot pertama, lalu memasang plugin/mod-nya. Hanya untuk egg Java (Paper/Spigot/Fabric/…).
                  </span>
                </span>
              </label>
              <div>
                <button type="button" className="p" disabled={creating} onClick={() => void create()}>
                  {creating ? "membuat…" : "Buat server"}
                </button>
              </div>
            </div>
          </div>
          )}
        </Panel>
      ) : null}
    </>
  );
}
