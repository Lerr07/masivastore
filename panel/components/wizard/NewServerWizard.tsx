"use client";

// Wizard buat server, 7 langkah, diport dari index.html (W + wzShow + ensureHost).
// Bedanya: state W jadi satu objek di komponen ini (bukan variabel global), dan
// pembuatan server dijalankan sebagai JOB — POST langsung balas, progres dibaca
// dari /api/provision/status sehingga tab boleh ditutup.

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useServers } from "@/components/providers/ServersProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { Icon } from "@/components/shell/Icon";
import { useFetch } from "@/hooks/useFetch";
import { usePolling } from "@/hooks/usePolling";
import { jpost } from "@/lib/api";
import type { NodeView } from "@/lib/types";

/** Versi yang tampil tanpa bertanya: cukup untuk memilih "terbaru" atau satu langkah di bawahnya. */
const VERSION_LIMIT = 12;

const SOFTWARE = [
  { id: "fabric", name: "Fabric Optimal", desc: "Fabric + mod performa. Tanpa plugin.", rec: true },
  { id: "paper", name: "Paper", desc: "Ekosistem plugin Bukkit.", rec: false },
  { id: "purpur", name: "Purpur", desc: "Fork Paper, lebih banyak opsi.", rec: false },
  { id: "vanilla", name: "Vanilla", desc: "Tanpa mod/plugin.", rec: false },
  { id: "bedrock", name: "PowerNukkitX", desc: "Bedrock Edition — port UDP 19132, config pnx.yml, tanpa RCON.", rec: false },
] as const;

const NAME_CHIPS = ["Survival World", "Creative Hub", "SMP Server", "Mini Games", "Modded World"];
const STEPS = ["Nama", "Software", "Versi", "RAM", "Pengaturan", "Mod", "Mesin"];
const HEAP_PRESETS = [512, 1024, 2048, 3072, 4096];

type Progress = {
  id: number;
  pct: number;
  phase: string;
  status: "running" | "done" | "failed";
  error?: string | null;
};

export function NewServerWizard() {
  const router = useRouter();
  const { rows, refresh } = useServers();
  const { show } = useToast();

  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [motd, setMotd] = useState("");
  const [software, setSoftware] = useState<string>("fabric");
  const [mc, setMc] = useState("");
  const [versionQuery, setVersionQuery] = useState("");
  const [showAllVersions, setShowAllVersions] = useState(false);
  const [heap, setHeap] = useState(1024);
  // 0 = tanpa batas, 100 = 1 core. Overcommit CPU boleh, RAM tidak.
  const [cpu, setCpu] = useState(100);
  const [ownerId, setOwnerId] = useState("");
  const [users, setUsers] = useState<Array<{ id: number; username: string; name: string }>>([]);
  const [port, setPort] = useState(0);
  const [domain, setDomain] = useState("");
  const [maxPlayers, setMaxPlayers] = useState(20);
  const [gamemode, setGamemode] = useState("survival");
  const [difficulty, setDifficulty] = useState("normal");
  const [seed, setSeed] = useState("");
  const [viewDistance, setViewDistance] = useState(8);
  const [simDistance, setSimDistance] = useState(4);
  const [onlineMode, setOnlineMode] = useState(true);
  const [whitelist, setWhitelist] = useState(false);
  const [perfTemplate, setPerfTemplate] = useState(true);
  const [eula, setEula] = useState(false);
  const [targetId, setTargetId] = useState("");
  const [ip, setIp] = useState("");
  const [kind, setKind] = useState<"agent" | "new">("agent");
  const [ssh, setSsh] = useState({ user: "root", password: "" });
  const [ensureNote, setEnsureNote] = useState<string | null>(null);
  const [ensuring, setEnsuring] = useState(false);
  const [jobId, setJobId] = useState<number | null>(null);
  const navigated = useRef(false);

  // Port dibiarkan 0 = "alokasikan otomatis dari node". Bedrock/Java hanya
  // mengisi default kalau pengguna benar-benar mengetik nilai port.

  // Default ke agent yang benar-benar merespons: agent mati tidak bisa dipakai
  // untuk membaca daftar versi/perfset, dan itu bukan kesalahan pengguna.
  const proxyTarget = targetId || rows.find((r) => r.status)?.id || rows[0]?.id || "";

  // Daftar versi & template performa dijawab panel (/api/provision/*), bukan agent:
  // server pertama dibuat sebelum ada agent/server terdaftar sama sekali.
  const versionsUrl =
    step === 3 ? `/api/provision/versions?software=${encodeURIComponent(software)}` : null;
  const versions = useFetch<{ versions?: string[] }>(versionsUrl);

  const perfUrl =
    step === 6 && mc
      ? `/api/provision/perfset?software=${encodeURIComponent(software)}&mc=${encodeURIComponent(mc)}`
      : null;
  const perfset = useFetch<{ items?: Array<{ slug: string; file?: string; reason?: string; available?: boolean }> }>(perfUrl);

  const progressState = usePolling<{ progress: Progress | null }>(jobId ? "/api/provision/status" : null, 1500);
  const progress = progressState.data?.progress ?? null;

  // hosts = mesin yang punya agent (diisi /add atau otomatis saat provision).
  const hostsState = useFetch<{ hosts?: NodeView[] }>("/api/hosts");

  // Satu daftar mesin: setiap baris tabel `hosts` = satu mesin yang punya agent.
  // Server yang berjalan di mesin itu hanya keterangan, bukan pilihan terpisah.
  // hosts = node (base agent). Mesin yang di daftar = node yang masih kosong;
  // node yang sudah penuh dijangkau lewat "Ketik IP mesin".
  const machines = (hostsState.data?.hosts ?? []).filter((h) => h.servers.length === 0);
  const busyNodes = (hostsState.data?.hosts ?? []).filter((h) => h.servers.length > 0);
  const selectedHost = ip;
  // Domain node yang dipilih: jadi default domain server baru (boleh ditimpa).
  const nodeDomain = (hostsState.data?.hosts ?? []).find((h) => h.host === selectedHost)?.domain?.trim() ?? "";

  // Pilihan harus selalu mesin yang ada di daftar. hosts dan servers tiba tidak
  // bersamaan: pilihan awal bisa menunjuk mesin yang ternyata sudah punya server.
  const pickable = [...machines, ...busyNodes];
  useEffect(() => {
    if (kind !== "agent") return;
    if (pickable.some((m) => m.host === ip)) return;
    setIp((pickable.find((m) => (m as { servers: unknown[] }).servers?.length === 0) ?? pickable[0])?.host ?? "");
  }, [kind, ip, machines, busyNodes]);

  const pickAgent = (hostIp: string) => {
    setKind("agent");
    setIp(hostIp);
    setTargetId("");
    setEnsureNote(null);
  };
  const pickNew = () => {
    setKind("new");
    setIp("");
    setTargetId("");
    setEnsureNote(null);
  };

  // Versi default: yang terbaru.
  useEffect(() => {
    if (!mc && versions.data?.versions?.length) setMc(versions.data.versions[0]);
  }, [versions.data, mc]);

  /* Daftar versi penuh bisa 100+ entri. Pilih yang terbaru, atau cari — jangan
     menyodorkan dinding chip dan menyuruh orang memindainya. */
  const allVersions = versions.data?.versions ?? [];
  const vq = versionQuery.trim().toLowerCase();
  const searched = vq ? allVersions.filter((v) => v.toLowerCase().includes(vq)) : allVersions;
  const shownVersions = vq || showAllVersions ? searched.slice(0, 60) : allVersions.slice(0, VERSION_LIMIT);

  // Selesai / gagal → sekali saja.
  useEffect(() => {
    if (!progress || navigated.current) return;
    if (progress.status === "done") {
      navigated.current = true;
      show(`server dibuat: ${progress.phase}`);
      refresh();
      router.push("/servers");
    } else if (progress.status === "failed") {
      navigated.current = true;
      show(`gagal: ${progress.error ?? progress.phase}`, "err");
    }
  }, [progress, refresh, router, show]);

  const canNext = useMemo(() => {
    if (step === 1) return name.trim().length > 0;
    // EULA Mojang tidak berlaku untuk PowerNukkitX — jangan halangi pembuatan server bedrock.
    if (step === 2) return eula || software === "bedrock";
    if (step === 3) return !!mc;
    if (step === 7) return !!ip;
    return true;
  }, [step, name, eula, mc, proxyTarget, ip]);

  const ensureHost = async () => {
    if (!ip.trim()) return true;
    setEnsuring(true);
    setEnsureNote(null);
    try {
      const res = await jpost<{ ok?: boolean; note?: string; error?: string }>("/api/hosts/ensure", {
        host: ip.trim(),
        user: ssh.user.trim() || "root",
        password: ssh.password,
      });
      if (!res.ok) {
        setEnsureNote(`✗ ${res.error ?? "agent gagal diverifikasi"}`);
        return false;
      }
      setEnsureNote(`✓ ${res.note ?? "agent siap"}`);
      refresh();
      return true;
    } catch (e) {
      setEnsureNote(`✗ ${(e as Error).message}`);
      return false;
    } finally {
      setEnsuring(false);
    }
  };

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/users", { cache: "no-store" });
        if (!r.ok) return;
        const j = (await r.json()) as { users?: Array<{ id: number; username: string; name: string }> };
        setUsers(j.users ?? []);
      } catch {
        /* pemilih pemilik opsional: tanpa daftar, server tetap bisa dibuat */
      }
    })();
  }, []);

  const create = async () => {
    if (!(await ensureHost())) return;

    // Pre-check kapasitas: RAM tidak boleh overcommit (CPU boleh). Lebih baik
    // ditolak di sini dengan angka, daripada job provisioning gagal di tengah.
    const node = (hostsState.data?.hosts ?? []).find((h) => h.host === ip.trim());
    const needMb = heap + 768;
    if (node?.capacity && needMb > node.capacity.free_mem_mb) {
      show(
        `RAM node ${node.host} tidak cukup: butuh ${needMb} MB, sisa ${node.capacity.free_mem_mb} MB`,
        "err",
      );
      return;
    }

    const payload = {
      name: name.trim(),
      motd: motd.trim() || name.trim(),
      software,
      mc_version: mc,
      heap_mb: heap,
      ram_mb: heap + 768,
      cpu_pct: cpu,
      owner_id: ownerId ? Number(ownerId) : undefined,
      port,
      domain: domain.trim(),
      max_players: maxPlayers,
      gamemode,
      difficulty,
      seed: seed.trim(),
      view_distance: viewDistance,
      sim_distance: simDistance,
      online_mode: onlineMode,
      whitelist,
      perf_template: perfTemplate,
      eula: true,
      extras: {},
      mods: [],
    };

    try {
      const res = await jpost<{ jobId: number }>("/api/provision", { host: ip.trim(), target: proxyTarget, payload });
      setJobId(res.jobId);
      navigated.current = false;
      show(`pembuatan server dimulai (job #${res.jobId})`);
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    }
  };

  const running = progress?.status === "running" || (jobId !== null && !progress);

  return (
    <>
      <div className="ph">
        <div>
          <h1>Buat server</h1>
          <p>
            Langkah {step} dari 7 · {STEPS[step - 1]}
          </p>
        </div>
        <div className="act">
          <button type="button" onClick={() => setStep((s) => Math.max(1, s - 1))} disabled={step === 1 || running}>
            Kembali
          </button>
          <button
            type="button"
            className="p"
            disabled={!canNext || running}
            onClick={() => {
              if (step < 7) setStep((s) => s + 1);
              else void create();
            }}
          >
            {step === 7 ? (running ? "Membuat…" : "Buat server") : "Berikutnya"}
          </button>
        </div>
      </div>

      <div className="wz-prog">
        <i style={{ width: `${Math.round((100 * step) / 7)}%` }} />
      </div>

      <Panel>
        <div className="pad">
          <div className="wz-lay">
            <ul className="wz-steps">
              {STEPS.map((label, i) => {
                const n = i + 1;
                return (
                  <li key={label} className={n === step ? "on" : n < step ? "done" : undefined}>
                    <b>{n < step ? "✓" : n}</b>
                    <span>{label}</span>
                  </li>
                );
              })}
            </ul>

            <div>
              {step === 1 ? (
                <div>
                  <div className="set">
                    <label htmlFor="wz-name">Nama server</label>
                    <input
                      id="wz-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="mis. Purbalingga"
                    />
                  </div>
                  <div className="set" style={{ marginTop: 10 }}>
                    <label htmlFor="wz-motd">MOTD (kosongkan = nama server)</label>
                    <input
                      id="wz-motd"
                      type="text"
                      value={motd}
                      onChange={(e) => setMotd(e.target.value)}
                      placeholder="mabar"
                    />
                  </div>
                  <div className="chips" style={{ marginTop: 10 }}>
                    {NAME_CHIPS.map((chip) => (
                      <button key={chip} type="button" className="chip" onClick={() => setName(chip)}>
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {step === 2 ? (
                <div>
                  <div className="set-grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))" }}>
                    {SOFTWARE.map((sw) => (
                      <div
                        key={sw.id}
                        className={software === sw.id ? "wz-card on" : "wz-card"}
                        onClick={() => {
                          setSoftware(sw.id);
                          setMc("");
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            setSoftware(sw.id);
                            setMc("");
                          }
                        }}
                      >
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <b style={{ fontSize: 13 }}>{sw.name}</b>
                          {sw.rec ? <span className="chip ok">disarankan</span> : null}
                        </div>
                        <div className="mut" style={{ marginTop: 3 }}>
                          {sw.desc}
                        </div>
                      </div>
                    ))}
                  </div>
                  <label className="hint" style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 14 }}>
                    <input type="checkbox" checked={eula} onChange={(e) => setEula(e.target.checked)} />
                    <span>
                      Saya menyetujui{" "}
                      <a href="https://www.minecraft.net/eula" target="_blank" rel="noopener noreferrer">
                        EULA Minecraft
                      </a>{" "}
                      — wajib sebelum server dibuat.
                    </span>
                  </label>
                </div>
              ) : null}

              {step === 3 ? (
                <div>
                  {versions.loading ? <span className="mut">memuat versi…</span> : null}
                  {versions.error ? <span className="mut">{versions.error}</span> : null}
                  <label className="search" style={{ marginTop: 2, marginBottom: 8 }}>
                    <Icon name="search" />
                    <input
                      type="text"
                      value={versionQuery}
                      onChange={(e) => setVersionQuery(e.target.value)}
                      placeholder="Cari versi, mis. 1.20.4"
                      aria-label="Cari versi Minecraft"
                    />
                  </label>
                  <div className="chips">
                    {shownVersions.map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={v === mc ? "chip p" : "chip"}
                        onClick={() => setMc(v)}
                      >
                        {v}
                        {v === allVersions[0] ? " · terbaru" : ""}
                      </button>
                    ))}
                  </div>
                  {allVersions.length > VERSION_LIMIT && !versionQuery.trim() ? (
                    <button type="button" className="ghost" style={{ marginTop: 8 }} onClick={() => setShowAllVersions((s) => !s)}>
                      {showAllVersions ? "Ringkas daftar" : `Lihat semua ${allVersions.length} versi`}
                    </button>
                  ) : null}
                  <p className="hint" style={{ marginTop: 12 }}>
                    {allVersions.length} versi tersedia untuk {software}.
                    {shownVersions.length < allVersions.length && !versionQuery.trim()
                      ? " Yang tampil yang terbaru dulu; versi lama ada di balik “Lihat semua”."
                      : ""}
                  </p>
                </div>
              ) : null}

              {step === 4 ? (
                <div>
                  <div className="set">
                    <label htmlFor="wz-heap">Heap JVM — {heap} MB</label>
                    <input
                      id="wz-heap"
                      type="range"
                      min={512}
                      max={8192}
                      step={256}
                      value={heap}
                      onChange={(e) => setHeap(Number(e.target.value))}
                    />
                  </div>
                  <div className="btns" style={{ marginTop: 10 }}>
                    {HEAP_PRESETS.map((preset) => (
                      <button key={preset} type="button" onClick={() => setHeap(preset)}>
                        {preset} MB
                      </button>
                    ))}
                  </div>
                  <div className="set-grid" style={{ marginTop: 12 }}>
                    <div className="set">
                      <label htmlFor="wz-cpu">Jatah CPU (%) — 100 = 1 core, 0 = tanpa batas</label>
                      <input
                        id="wz-cpu"
                        type="number"
                        min={0}
                        max={800}
                        step={25}
                        value={cpu}
                        onChange={(e) => setCpu(Math.max(0, Number(e.target.value) || 0))}
                      />
                    </div>
                    <div className="set">
                      <label htmlFor="wz-owner">Pemilik</label>
                      <select id="wz-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                        <option value="">tanpa pemilik (operator)</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.username})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <p className="hint" style={{ marginTop: 10 }}>
                    Batas memori layanan otomatis {heap + 768} MB (heap + 768 untuk JVM dan OS).
                    Jatah CPU ditulis ke unit systemd saat server lahir.
                  </p>
                </div>
              ) : null}

              {step === 5 ? (
                <div className="set-grid">
                  <div className="set">
                    <label htmlFor="wz-port">Port</label>
                    <input
                      id="wz-port"
                      type="number"
                      value={port || ""}
                      placeholder="otomatis dari node"
                      onChange={(e) => setPort(Number(e.target.value) || 0)}
                    />
                  </div>
                  <div className="set">
                    <label htmlFor="wz-domain">Domain</label>
                    <input id="wz-domain" type="text" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder={nodeDomain || "domain node (otomatis)"} />
                    <small className="hint" style={{ marginTop: 6, display: "block" }}>{domain.trim() ? "dipakai untuk server ini" : nodeDomain ? `ikut node: ${nodeDomain}` : "node belum punya domain — alamat pakai IP:port"}</small>
                  </div>
                  <div className="set">
                    <label htmlFor="wz-max">Maks pemain</label>
                    <input
                      id="wz-max"
                      type="number"
                      value={maxPlayers}
                      onChange={(e) => setMaxPlayers(Number(e.target.value) || 20)}
                    />
                  </div>
                  <div className="set">
                    <label htmlFor="wz-gm">Gamemode</label>
                    <select id="wz-gm" value={gamemode} onChange={(e) => setGamemode(e.target.value)}>
                      {["survival", "creative", "adventure", "spectator"].map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="set">
                    <label htmlFor="wz-diff">Difficulty</label>
                    <select id="wz-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                      {["peaceful", "easy", "normal", "hard"].map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="set">
                    <label htmlFor="wz-seed">Seed (kosong = acak)</label>
                    <input id="wz-seed" type="text" value={seed} onChange={(e) => setSeed(e.target.value)} />
                  </div>
                  <div className="set">
                    <label htmlFor="wz-vd">View / simulation distance</label>
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        id="wz-vd"
                        type="number"
                        value={viewDistance}
                        onChange={(e) => setViewDistance(Number(e.target.value) || 8)}
                      />
                      <input
                        type="number"
                        value={simDistance}
                        aria-label="Simulation distance"
                        onChange={(e) => setSimDistance(Number(e.target.value) || 4)}
                      />
                    </div>
                  </div>
                  <label className="hint" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input type="checkbox" checked={onlineMode} onChange={(e) => setOnlineMode(e.target.checked)} />
                    Online mode (verifikasi akun Mojang)
                  </label>
                  <label className="hint" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input type="checkbox" checked={whitelist} onChange={(e) => setWhitelist(e.target.checked)} />
                    Whitelist aktif
                  </label>
                </div>
              ) : null}

              {step === 6 ? (
                <div>
                  <label className="hint" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input type="checkbox" checked={perfTemplate} onChange={(e) => setPerfTemplate(e.target.checked)} />
                    Pasang template mod performa
                  </label>
                  <ul className="tasks" style={{ marginTop: 10 }}>
                    {perfset.loading ? (
                      <li>
                        <span className="box" />
                        <span className="nm">memuat…</span>
                      </li>
                    ) : (perfset.data?.items ?? []).length === 0 ? (
                      <li>
                        <span className="box" />
                        <span className="nm">software ini tidak memakai mod/plugin</span>
                      </li>
                    ) : (
                      (perfset.data?.items ?? []).map((item) => (
                        <li key={item.slug}>
                          <span className={item.available ? "box ok" : "box"}>{item.available ? "✓" : "×"}</span>
                          <span className="nm">
                            {item.slug}
                            <br />
                            <span className="tm">{item.file || item.reason || ""}</span>
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              ) : null}

              {step === 7 ? (
                <div>
                  <div className="set-group">
                    <h3>
                      Mesin tanpa server<span>{machines.length} agent siap</span>
                    </h3>
                  </div>
                  {machines.length === 0 ? (
                    <p className="hint" style={{ margin: "0 0 14px" }}>
                      Semua node sudah punya server
                      {busyNodes.length ? ` (${busyNodes.map((n) => `${n.host} · ${n.servers.length}`).join(", ")})` : ""}.
                      Server kedua tetap bisa dibuat di node yang sama: pilih “Ketik IP mesin” di bawah lalu isi
                      IP-nya — agent-nya sudah terpasang, password SSH boleh dikosongkan. Port yang sudah dipakai
                      server lain otomatis digeser ke port kosong berikutnya.
                    </p>
                  ) : (
                    <ul className="pick">
                      {machines.map((m) => {
                        const on = kind === "agent" && ip === m.host;
                        return (
                          <li key={m.host} className={on ? "on" : ""}>
                            <label>
                              <input type="radio" name="wz-machine" checked={on} onChange={() => pickAgent(m.host)} />
                              <span className="nm">{m.host}</span>
                              <span className="meta">
                                {m.capacity
                                  ? `${m.capacity.cores} core · ${m.capacity.mem_mb} MB · sisa ${m.capacity.free_mem_mb} MB`
                                  : "kapasitas tak terbaca (agent lama)"}
                              </span>
                              <span className="sp" />
                              <span className="chip ok">agent siap</span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  <p className="hint" style={{ margin: "0 0 14px" }}>
                    Server baru dibuat di mesin yang dipilih. Agent sudah terpasang di mesin-mesin ini, jadi tidak perlu
                    SSH.
                  </p>

                  {busyNodes.length ? (
                    <>
                      <div className="set-group">
                        <h3>
                          Node yang sudah punya server<span>tambah server kedua</span>
                        </h3>
                      </div>
                      <ul className="pick">
                        {busyNodes.map((n) => {
                          const on = kind === "agent" && ip === n.host;
                          return (
                            <li key={n.host} className={on ? "on" : ""}>
                              <label>
                                <input type="radio" name="wz-machine" checked={on} onChange={() => pickAgent(n.host)} />
                                <span className="nm">{n.host}</span>
                                <span className="meta">
                                  {n.servers.length} server: {n.servers.map((x) => `${x.name}:${x.port}`).join(", ")}
                                </span>
                                <span className="sp" />
                                <span className="chip ok">agent siap</span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="hint" style={{ margin: "0 0 14px" }}>
                        Agent sudah ada di node ini — server kedua dibuat tanpa SSH. Kalau port Minecraft-nya sudah
                        dipakai server lain di node ini, wizard otomatis memakai port kosong berikutnya.
                      </p>
                    </>
                  ) : null}
                  <div className="set-group">
                    <h3>
                      Mesin lain<span>pasang agent dulu</span>
                    </h3>
                  </div>
                  <ul className="pick">
                    <li className={kind === "new" ? "on" : ""}>
                      <label>
                        <input type="radio" name="wz-machine" checked={kind === "new"} onChange={pickNew} />
                        <span className="nm">Ketik IP mesin</span>
                        <span className="meta">agent dipasang atau diverifikasi</span>
                        <span className="sp" />
                      </label>
                      {kind === "new" ? (
                        <div className="pick-sub">
                          <div className="set-grid">
                            <div className="set">
                              <label htmlFor="wz-ip">IP / host tujuan</label>
                              <input
                                id="wz-ip"
                                type="text"
                                value={ip}
                                onChange={(e) => setIp(e.target.value)}
                                placeholder="192.168.1.63"
                              />
                            </div>
                            <div className="set">
                              <label htmlFor="wz-user">User SSH</label>
                              <input
                                id="wz-user"
                                type="text"
                                value={ssh.user}
                                onChange={(e) => setSsh({ ...ssh, user: e.target.value })}
                              />
                            </div>
                            <div className="set">
                              <label htmlFor="wz-pass">Password SSH</label>
                              <input
                                id="wz-pass"
                                type="password"
                                value={ssh.password}
                                onChange={(e) => setSsh({ ...ssh, password: e.target.value })}
                                placeholder="kosongkan = hanya verifikasi"
                                autoComplete="off"
                              />
                            </div>
                          </div>
                          <div className="btns" style={{ marginTop: 10 }}>
                            <button type="button" onClick={() => void ensureHost()} disabled={ensuring || !ip.trim()}>
                              {ensuring ? "Memeriksa…" : "Pasang / verifikasi agent"}
                            </button>
                            {ensureNote ? <span className="mut">{ensureNote}</span> : null}
                          </div>
                        </div>
                      ) : null}
                    </li>
                  </ul>

                  <div className="set-group" style={{ marginTop: 18 }}>
                    <h3>
                      Ringkasan<span>cek sebelum dibuat</span>
                    </h3>
                  </div>
                  <ul className="tasks">
                    {[
                      ["Nama", name || "(tanpa nama)"],
                      ["Software", software],
                      ["Versi", mc || "-"],
                      ["Heap", `${heap} MB`],
                      ["Alamat", domain.trim() || nodeDomain || `${selectedHost || "-"}:${port || "otomatis"}`],
                      ["Template performa", perfTemplate ? "ya" : "tidak"],
                    ].map(([k, v]) => (
                      <li key={k}>
                        <span className="box ok">•</span>
                        <span className="nm">
                          {k}
                          <br />
                          <span className="tm">{v}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {progress ? (
                <div style={{ marginTop: 16 }}>
                  <div className="wz-prog" style={{ marginBottom: 8 }}>
                    <i
                      style={{
                        width: `${Math.max(2, Math.min(100, progress.pct))}%`,
                        background: progress.status === "failed" ? "var(--bad)" : undefined,
                      }}
                    />
                  </div>
                  <p className="hint" style={{ margin: 0 }}>
                    <b>{Math.round(progress.pct)}%</b> · {progress.phase}
                    {progress.error ? ` — ${progress.error}` : ""}
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </Panel>
    </>
  );
}
