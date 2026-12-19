"use client";

// Tab API: kunci API klien ala Pterodactyl untuk mengendalikan server dari
// luar panel. Nilai kunci hanya ditampilkan sekali saat dibuat.

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner, SkeletonLines, EmptyState } from "@/components/ui/States";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/providers/ToastProvider";
import { copyText } from "@/lib/clipboard";

type KeyRow = { id: number; name: string; prefix: string; scopes: string; created_at: string; last_used_at: string | null };

const SCOPE_LABEL: Array<[string, string, string]> = [
  ["read", "Baca", "lihat status & resource server"],
  ["control", "Kontrol", "start, stop, restart, kill"],
  ["console", "Konsol", "kirim perintah ke konsol"],
];

export function ApiPanel({ uuid }: { uuid: string }) {
  const { show } = useToast();
  const { confirm, ui: confirmUi } = useConfirmDialog();
  const [keys, setKeys] = useState<KeyRow[] | null>(null);
  const [canWrite, setCanWrite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["read", "control"]);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/wings/apikeys?uuid=${encodeURIComponent(uuid)}`, { cache: "no-store" });
      const j = (await res.json().catch(() => ({}))) as { keys?: KeyRow[]; can_write?: boolean; error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setKeys(j.keys ?? []);
      setCanWrite(Boolean(j.can_write));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [uuid]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/wings/apikeys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uuid, name: name.trim() || "api key", scopes }),
      });
      const j = (await res.json().catch(() => ({}))) as { key?: string; error?: string };
      if (!res.ok || !j.key) throw new Error(j.error ?? `HTTP ${res.status}`);
      setFresh(j.key);
      setName("");
      show("API key dibuat — salin sekarang, tidak ditampilkan lagi");
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (k: KeyRow) => {
    const ok = await confirm({
      title: `Cabut API key "${k.name}"?`,
      detail: `Kunci berawalan ${k.prefix}… langsung ditolak untuk semua permintaan. Aplikasi yang memakainya berhenti bisa mengendalikan server.`,
      confirmLabel: "Ya, cabut kunci",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/wings/apikeys?id=${k.id}`, { method: "DELETE" });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show("API key dicabut");
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={() => void load()} />;
  if (keys === null) return <SkeletonLines rows={3} />;

  const base = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <Panel title="API" sub="API klien · Bearer key">
      {confirmUi}
      <div className="pad">
        <p className="hint" style={{ marginTop: 0, maxWidth: "72ch" }}>
          Kunci API mengendalikan server ini dari luar panel dengan header{" "}
          <span className="mono">Authorization: Bearer &lt;key&gt;</span>. Kunci terikat ke akun Anda dan server ini.
        </p>

        {fresh ? (
          <div className="apikey-fresh">
            <span className="hint" style={{ display: "block", marginBottom: 6 }}>
              Kunci baru — salin sekarang, nilai ini tidak ditampilkan lagi:
            </span>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <code className="mono apikey-val">{fresh}</code>
              <button type="button" className="p" onClick={() => void copyText(fresh).then(() => show("kunci disalin")).catch(() => show("gagal menyalin", "err"))}>
                Salin
              </button>
              <button type="button" className="ghost" onClick={() => setFresh(null)}>
                Sembunyikan
              </button>
            </div>
            <pre className="apikey-ex">{`curl -H "Authorization: Bearer ${fresh}" \\\n  ${base}/api/client/servers/${uuid}\n\ncurl -X POST -H "Authorization: Bearer ${fresh}" -H "Content-Type: application/json" \\\n  -d '{"action":"restart"}' ${base}/api/client/servers/${uuid}/power`}</pre>
          </div>
        ) : null}

        {keys.length === 0 ? (
          <EmptyState title="Belum ada API key" message="Buat kunci pertama di formulir bawah." />
        ) : (
          <div className="list">
            {keys.map((k) => (
              <div key={k.id} className="row">
                <div className="nm">
                  <b>{k.name}</b>
                  <span>
                    <span className="mono">{k.prefix}…</span> · {k.scopes} ·{" "}
                    {k.last_used_at ? `terakhir dipakai ${new Date(k.last_used_at).toLocaleString("id-ID")}` : "belum pernah dipakai"}
                  </span>
                </div>
                {canWrite ? (
                  <div className="btns">
                    <button type="button" className="d" disabled={busy} onClick={() => void revoke(k)}>
                      Cabut
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}

        {canWrite ? (
          <form
            className="apikey-form"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <label className="field">
              <span>Nama kunci</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. bot discord" maxLength={60} />
            </label>
            <fieldset className="scopes">
              <legend className="hint">Izin</legend>
              {SCOPE_LABEL.map(([id, label, desc]) => {
                const locked = id === "read";
                const on = scopes.includes(id);
                return (
                  <label key={id} className="scope">
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={locked}
                      onChange={(e) => setScopes((prev) => (e.target.checked ? [...prev, id] : prev.filter((s) => s !== id)))}
                    />
                    <span>
                      <b>{label}</b> <span className="mut">— {desc}</span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <button type="submit" className="p" disabled={busy}>
              {busy ? "membuat…" : "Buat API key"}
            </button>
          </form>
        ) : (
          <p className="hint" style={{ marginBottom: 0 }}>
            Akses Anda hanya baca di server ini.
          </p>
        )}
      </div>
    </Panel>
  );
}
