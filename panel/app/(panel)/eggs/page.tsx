"use client";

// Halaman Eggs: daftar egg Pterodactyl + impor JSON.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorBanner, SkeletonLines } from "@/components/ui/States";

// Bentuk dari GET /api/wings/eggs — sudah diratakan, bukan JSON mentah egg.
type EggRow = {
  id: number;
  uuid: string;
  name: string;
  images: Record<string, string>;
  startup: string | null;
  description: string | null;
  variables: number;
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

export default function EggsPage() {
  const { show } = useToast();
  const [rows, setRows] = useState<EggRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [allowed, setAllowed] = useState<boolean | null>(null);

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
      const r = await api<EggRow[]>("/api/wings/eggs");
      setRows(Array.isArray(r) ? r : []);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const importEgg = async (payload: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api("/api/wings/eggs", { method: "POST", body: JSON.stringify(payload) });
      show("Egg diimpor");
      setText("");
      setUrl("");
      await load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const importFromUrl = () => void importEgg({ url });

  const importFromFile = (file: File) => {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const parsed = JSON.parse(String(fr.result)) as Record<string, unknown>;
        void importEgg(parsed);
      } catch (e) {
        show(`file bukan JSON valid: ${(e as Error).message}`, "err");
      }
    };
    fr.onerror = () => show("gagal baca file", "err");
    fr.readAsText(file);
  };

  return (
    <>
      {allowed === false ? (
        <p className="pad mut">Halaman Eggs hanya untuk admin. Server Anda ada di <Link href="/servers">Servers</Link>.</p>
      ) : (
        <>
      <div className="ph">
        <div>
          <h1>Eggs</h1>
          <p>Template Pterodactyl: image Docker, perintah startup, dan variabel yang bisa diisi saat membuat server.</p>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      <Panel title="Tersedia">
        {rows === null ? (
          <SkeletonLines rows={4} />
        ) : rows.length === 0 ? (
          <EmptyState title="Belum ada egg" message="Impor JSON egg Pterodactyl di bawah." />
        ) : (
          <div className="list">
            {rows.map((e) => (
              <div key={e.id} className="row">
                <div className="nm">
                  <b>{e.name}</b>
                  <span>
                    {Object.keys(e.images ?? {}).length} image · {e.variables ?? 0} variabel
                    {e.description ? ` · ${e.description.slice(0, 70)}` : ""}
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
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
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
            <button type="button" className="p" disabled={busy || !url.trim()} onClick={importFromUrl}>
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
                  if (f) importFromFile(f);
                  e.currentTarget.value = "";
                }}
              />
            </label>
          </div>
          <p className="hint" style={{ margin: "0 0 8px" }}>atau tempel JSON-nya langsung:</p>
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
            Tempel JSON egg Pterodactyl apa adanya. Field yang dipakai panel: <span className="mono">name</span>,{" "}
            <span className="mono">docker_images</span>, <span className="mono">startup</span>,{" "}
            <span className="mono">variables</span>, <span className="mono">scripts.installation</span>.
          </p>
        </div>
      </Panel>
        </>
      )}
    </>
  );
}
