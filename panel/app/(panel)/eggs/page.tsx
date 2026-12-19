"use client";

// Halaman Eggs: nest (kelompok) + egg Pterodactyl, impor JSON, dan seed
// paket Minecraft sekali klik.
//
// Alur admin: buat nest → impor egg ke nest itu → server dibuat dari egg.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorBanner, SkeletonLines } from "@/components/ui/States";

type NestRow = { id: number; name: string; description: string | null };

// Bentuk dari GET /api/wings/eggs — sudah diratakan, bukan JSON mentah egg.
type EggRow = {
  id: number;
  uuid: string;
  name: string;
  nest_id: number | null;
  nest: string | null;
  images: Record<string, string>;
  startup: string | null;
  description: string | null;
  variables: number;
};

// Egg Minecraft dari parkervcp/eggs (repo egg resmi Pterodactyl).
const MC_EGGS: Array<{ label: string; url: string }> = [
  { label: "Paper", url: "https://raw.githubusercontent.com/parkervcp/eggs/master/game_eggs/minecraft/java/paper/egg-paper.json" },
  { label: "Vanilla", url: "https://raw.githubusercontent.com/parkervcp/eggs/master/game_eggs/minecraft/java/vanillacord/egg-vanilla-cord.json" },
  { label: "Fabric", url: "https://raw.githubusercontent.com/parkervcp/eggs/master/game_eggs/minecraft/java/fabric/egg-fabric.json" },
  { label: "Forge", url: "https://raw.githubusercontent.com/parkervcp/eggs/master/game_eggs/minecraft/java/forge/forge/egg-forge-enhanced.json" },
  { label: "NeoForge", url: "https://raw.githubusercontent.com/parkervcp/eggs/master/game_eggs/minecraft/java/neoforge/egg-neo-forge.json" },
  { label: "Purpur", url: "https://raw.githubusercontent.com/parkervcp/eggs/master/game_eggs/minecraft/java/purpur/egg-purpur.json" },
  { label: "Folia", url: "https://raw.githubusercontent.com/parkervcp/eggs/master/game_eggs/minecraft/java/folia/egg-folia.json" },
  { label: "Quilt", url: "https://raw.githubusercontent.com/parkervcp/eggs/master/game_eggs/minecraft/java/quilt/egg-quilt.json" },
  { label: "Spigot", url: "https://raw.githubusercontent.com/parkervcp/eggs/master/game_eggs/minecraft/java/spigot/egg-spigot.json" },
];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

export default function EggsPage() {
  const { show } = useToast();
  const [rows, setRows] = useState<EggRow[] | null>(null);
  const [nests, setNests] = useState<NestRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [seeding, setSeeding] = useState<string | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [nestId, setNestId] = useState<number | "">("");
  const [newNest, setNewNest] = useState("");
  const [filterNest, setFilterNest] = useState<"all" | number>("all");

  useEffect(() => {
    // Egg = template server; hanya admin yang mengelola.
    void fetch("/api/me")
      .then((r) => r.json())
      .then((j: { user?: { role?: string } }) => setAllowed(j.user?.role === "owner"))
      .catch(() => setAllowed(false));
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [e, n] = await Promise.all([
        api<EggRow[]>("/api/wings/eggs"),
        api<NestRow[]>("/api/wings/nests").catch(() => []),
      ]);
      setRows(Array.isArray(e) ? e : []);
      setNests(Array.isArray(n) ? n : []);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const importEgg = async (payload: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api("/api/wings/eggs", {
        method: "POST",
        body: JSON.stringify({ ...payload, nest_id: nestId === "" ? null : nestId }),
      });
      show(nestId === "" ? "Egg diimpor tanpa nest" : `Egg diimpor ke nest #${nestId}`);
      setText("");
      setUrl("");
      await load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const createNest = async () => {
    if (!newNest.trim()) return;
    try {
      const r = await api<{ id?: number }>("/api/wings/nests", {
        method: "POST",
        body: JSON.stringify({ name: newNest.trim() }),
      });
      show(`nest ${newNest.trim()} dibuat`);
      setNewNest("");
      if (r.id) setNestId(r.id);
      await load();
    } catch (e) {
      show((e as Error).message, "err");
    }
  };

  const seedMinecraft = async () => {
    // Butuh nest Minecraft dulu; kalau belum ada, bikin sekali jalan.
    let target: number | null =
      nests.find((n) => n.name.toLowerCase() === "minecraft")?.id ?? (nestId === "" ? null : nestId);
    if (!target) {
      try {
        const r = await api<{ id?: number }>("/api/wings/nests", {
          method: "POST",
          body: JSON.stringify({ name: "Minecraft", description: "Server Minecraft Java (paper, fabric, forge, …)" }),
        });
        target = r.id ?? null;
        await load();
      } catch (e) {
        show((e as Error).message, "err");
        return;
      }
    }
    if (!target) return show("gagal membuat nest Minecraft", "err");
    setNestId(target);

    const gagal: string[] = [];
    for (const egg of MC_EGGS) {
      setSeeding(egg.label);
      try {
        await api("/api/wings/eggs", { method: "POST", body: JSON.stringify({ url: egg.url, nest_id: target }) });
      } catch (e) {
        gagal.push(`${egg.label}: ${(e as Error).message}`);
      }
    }
    setSeeding(null);
    await load();
    show(
      gagal.length
        ? `${MC_EGGS.length - gagal.length}/${MC_EGGS.length} egg masuk — gagal: ${gagal.join("; ")}`
        : `${MC_EGGS.length} egg Minecraft siap`,
    );
  };

  if (allowed === false) {
    return (
      <p className="pad mut">
        Halaman Eggs hanya untuk admin. Server Anda ada di <Link href="/servers">Servers</Link>.
      </p>
    );
  }

  const shown = filterNest === "all" ? (rows ?? []) : (rows ?? []).filter((e) => e.nest_id === filterNest);
  const orphan = (rows ?? []).filter((e) => e.nest_id === null).length;

  return (
    <>
      <div className="ph">
        <div>
          <h1>Eggs</h1>
          <p>
            Nests mengelompokkan egg (Minecraft, Source, …). Egg berisi image Docker, perintah startup, dan variabel
            yang diisi saat server dibuat.
          </p>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      <Panel title="Nests" sub={`${nests.length} kelompok`}>
        <div className="pad">
          <div className="list">
            {nests.length === 0 ? (
              <p className="hint" style={{ margin: 0 }}>
                Belum ada nest. Buat <span className="mono">Minecraft</span> di bawah, atau pakai tombol seed.
              </p>
            ) : (
              nests.map((n) => (
                <div key={n.id} className="row">
                  <div className="nm">
                    <b>{n.name}</b>
                    <span>
                      {n.description || "tanpa deskripsi"} · {(rows ?? []).filter((e) => e.nest_id === n.id).length} egg
                    </span>
                  </div>
                  <div className="acts">
                    <button className="s" onClick={() => setFilterNest(n.id)}>
                      lihat egg
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
            <input
              value={newNest}
              onChange={(e) => setNewNest(e.target.value)}
              placeholder="Minecraft"
              style={{ maxWidth: 200 }}
            />
            <button className="p" disabled={!newNest.trim()} onClick={() => void createNest()}>
              Tambah nest
            </button>
            <button className="p" disabled={Boolean(seeding)} onClick={() => void seedMinecraft()}>
              {seeding ? `mengimpor ${seeding}…` : "Seed 9 egg Minecraft"}
            </button>
          </div>
        </div>
      </Panel>

      <Panel
        title="Daftar egg"
        sub={`${shown.length} egg${orphan && filterNest === "all" ? ` · ${orphan} tanpa nest` : ""}`}
      >
        <div className="pad" style={{ paddingBottom: 0 }}>
          <label>
            <span className="hint">Saring nest</span>{" "}
            <select
              value={filterNest === "all" ? "all" : filterNest}
              onChange={(e) => setFilterNest(e.target.value === "all" ? "all" : Number(e.target.value))}
            >
              <option value="all">semua</option>
              {nests.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {rows === null ? (
          <SkeletonLines rows={4} />
        ) : shown.length === 0 ? (
          <EmptyState title="Belum ada egg" message="Impor JSON egg Pterodactyl di bawah." />
        ) : (
          <div className="list">
            {shown.map((e) => (
              <div key={e.id} className="row">
                <div className="nm">
                  <b>{e.name}</b>
                  <span>
                    {e.nest ?? "tanpa nest"} · {Object.keys(e.images ?? {}).length} image · {e.variables ?? 0} variabel
                    {e.description ? ` · ${e.description.slice(0, 60)}` : ""}
                  </span>
                </div>
                <span className="chip">{(e.startup ?? "—").slice(0, 40)}</span>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Impor egg (PTDL_v2)">
        <div className="pad">
          <label>
            <span className="hint">Masukkan ke nest</span>{" "}
            <select
              value={nestId === "" ? "" : nestId}
              onChange={(e) => setNestId(e.target.value === "" ? "" : Number(e.target.value))}
            >
              <option value="">— tanpa nest —</option>
              {nests.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", margin: "12px 0" }}>
            <label style={{ flex: "1 1 320px" }}>
              <span className="hint">Dari URL (raw JSON/PTDL_v2)</span>
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://raw.githubusercontent.com/.../egg.json"
                className="mono"
                style={{ width: "100%" }}
              />
            </label>
            <button type="button" className="p" disabled={busy || !url.trim()} onClick={() => void importEgg({ url })}>
              {busy ? "mengimpor…" : "Impor dari URL"}
            </button>
            <label className="p" style={{ cursor: "pointer", display: "inline-flex", alignItems: "center" }}>
              <span>Pilih file…</span>
              <input
                type="file"
                accept=".json,application/json"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0];
                  if (f) {
                    const fr = new FileReader();
                    fr.onload = () => {
                      try {
                        void importEgg(JSON.parse(String(fr.result)) as Record<string, unknown>);
                      } catch (err) {
                        show(`file bukan JSON valid: ${(err as Error).message}`, "err");
                      }
                    };
                    fr.onerror = () => show("gagal baca file", "err");
                    fr.readAsText(f);
                  }
                  e.currentTarget.value = "";
                }}
              />
            </label>
          </div>
          <p className="hint" style={{ margin: "0 0 8px" }}>
            atau tempel JSON-nya langsung:
          </p>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            placeholder='{"name":"Paper 1.21","docker_images":{...},"startup":"java ...","variables":[...]}'
            style={{ width: "100%", fontFamily: "var(--mono, monospace)", fontSize: 12.5 }}
          />
          <div className="node-form" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="p"
              disabled={busy || !text.trim()}
              onClick={() => {
                try {
                  void importEgg(JSON.parse(text) as Record<string, unknown>);
                } catch (e) {
                  show(`JSON tidak valid: ${(e as Error).message}`, "err");
                }
              }}
            >
              {busy ? "mengimpor…" : "Impor egg"}
            </button>
          </div>
          <p className="hint" style={{ margin: "10px 0 0" }}>
            Field yang dipakai panel: <span className="mono">name</span>, <span className="mono">docker_images</span>,{" "}
            <span className="mono">startup</span>, <span className="mono">variables</span>,{" "}
            <span className="mono">scripts.installation</span>.
          </p>
        </div>
      </Panel>
    </>
  );
}
