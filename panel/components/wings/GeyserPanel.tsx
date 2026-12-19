"use client";

// Tab Bedrock: satu tombol untuk membuat server Java bisa dimasuki pemain
// Bedrock/HP. Klien tidak perlu tahu port, YAML, atau nama jar — panel yang
// memutuskan semuanya dari data node, lalu membuktikan hasilnya ke internet.

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner, SkeletonLines } from "@/components/ui/States";
import { useToast } from "@/components/providers/ToastProvider";
import { copyText } from "@/lib/clipboard";

type Candidate = { host: string; port: number; from: string };
type Verify = { ok: boolean; url: string; detail: string };
type State = {
  supported: boolean;
  reason?: string;
  flavor: string | null;
  mc: string | null;
  dir: string | null;
  jars: string[];
  config: string | null;
  values: Record<string, string>;
  internalPort: number | null;
  publicPort: number | null;
  candidates: Candidate[];
  advertise: string | null;
  running: boolean | null;
  verify: Verify | null;
  can_apply: boolean;
  can_write: boolean;
  job: number | null;
};
type Job = { id: number; phase: string | null; pct: number; status: "running" | "done" | "failed"; error: string | null; detail: string | null };

const JOIN_SLOT = "bedrock";

export function GeyserPanel({ uuid }: { uuid: string }) {
  const { show } = useToast();
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/wings/geyser?uuid=${encodeURIComponent(uuid)}&verify=1`);
      const j = (await res.json().catch(() => ({}))) as State & { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setState(j);
      setError(null);
      if (j.job) setBusy(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [uuid]);

  useEffect(() => {
    void load();
  }, [load]);

  // Progres dibaca dari tabel jobs: penerapan bisa lebih lama dari satu request.
  useEffect(() => {
    if (!busy) return;
    let alive = true;
    const tick = async () => {
      try {
        // Job id bisa hilang saat reload; cari lewat state server.
        const probe = await fetch(`/api/wings/geyser?uuid=${encodeURIComponent(uuid)}`);
        const ps = (await probe.json().catch(() => ({}))) as State;
        const id = job?.id ?? ps.job;
        if (alive && id && id !== job?.id) setJob({ id, phase: "menyiapkan…", pct: 0, status: "running", error: null, detail: null });
        if (!id) {
          if (alive) setBusy(false);
          return;
        }
        const res = await fetch(`/api/wings/geyser?job=${id}`);
        const j = (await res.json().catch(() => ({}))) as Job;
        if (!alive) return;
        setJob(j);
        if (j.status !== "running") {
          setBusy(false);
          if (j.status === "failed") {
            show(j.error ?? "konfigurasi gagal", "err");
          } else {
            const d = j.detail ? (JSON.parse(j.detail) as { join?: string }) : null;
            if (d?.join) setResult(d.join);
            show("konfigurasi Geyser selesai");
          }
          void load();
        }
      } catch {
        /* jaringan putus sesaat — coba lagi tick berikutnya */
      }
    };
    void tick();
    const t = setInterval(() => void tick(), 2500);
    return () => {
      alive = false;
      clearInterval(t);
    };
    // `job` sengaja tidak jadi dependensi supaya interval tidak dibuat ulang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, uuid, load, show]);

  const run = async () => {
    setBusy(true);
    setResult(null);
    setJob({ id: 0, phase: "menyiapkan…", pct: 0, status: "running", error: null, detail: null });
    try {
      const res = await fetch("/api/wings/geyser", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uuid }),
      });
      const j = (await res.json().catch(() => ({}))) as { job?: number; error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setJob({ id: Number(j.job ?? 0), phase: "menyiapkan…", pct: 0, status: "running", error: null, detail: null });
    } catch (e) {
      setBusy(false);
      setJob(null);
      show((e as Error).message, "err");
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={() => void load()} />;
  if (!state) return <SkeletonLines rows={4} />;

  const join = result ?? state.advertise ?? (state.candidates[0] ? `${state.candidates[0].host}:${state.candidates[0].port}` : null);
  const ready = state.verify?.ok === true;
  const notReady = state.values["bedrock.transport"] !== "nethernet" || state.values["bedrock.address"] !== "0.0.0.0";

  return (
    <>
      <Panel title="Bedrock / HP" sub={state.flavor ? `${state.flavor} ${state.mc ?? ""}`.trim() : undefined}>
        <div className="pad">
          {!state.supported ? (
            <p className="mut" style={{ margin: 0 }}>
              {state.reason}
            </p>
          ) : (
            <>
              <p className="mut" style={{ marginTop: 0 }}>
                Pemain Minecraft Bedrock (HP, tablet, Xbox) bisa masuk ke server Java ini lewat Geyser. Tidak perlu
                mengubah port atau berkas konfigurasi — klik sekali, panel menyalakan dan mengujinya sampai benar-benar
                bisa dipakai.
              </p>

              <div className="chips" style={{ marginBottom: 14 }}>
                <span className={`chip ${ready ? "chipok" : notReady ? "chipbad" : "warn"}`}>
                  {ready ? "Bedrock aktif & terjangkau" : notReady ? "belum dikonfigurasi" : "menunggu verifikasi"}
                </span>
                <span className="chip">Geyser {state.jars.some((n) => /^geyser/i.test(n)) ? "terpasang" : "belum ada"}</span>
                <span className="chip">Floodgate {state.jars.some((n) => /^floodgate/i.test(n)) ? "terpasang" : "tidak ada"}</span>
                <span className="chip">{state.running === null ? "server tak terjangkau" : state.running ? "server menyala" : "server mati"}</span>
              </div>

              {join ? (
                <div style={{ marginBottom: 14 }}>
                  <span className="hint" style={{ display: "block", marginBottom: 4 }}>
                    Alamat yang diketik pemain Bedrock
                  </span>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <span className="mono" style={{ fontSize: 16 }}>
                      {join}
                    </span>
                    <button
                      type="button"
                      className="s"
                      onClick={() => void copyText(join).then(() => show("alamat disalin")).catch(() => show("gagal menyalin", "err"))}
                    >
                      Salin
                    </button>
                  </div>
                </div>
              ) : null}

              {state.verify && !ready ? (
                <p className="hint" style={{ marginTop: 0, color: "var(--bad)" }}>
                  Uji terakhir gagal: {state.verify.url} → {state.verify.detail}
                </p>
              ) : null}

              {busy ? (
                <div style={{ marginBottom: 6 }}>
                  <p className="hint" style={{ margin: "0 0 6px" }}>
                    {job?.phase ?? "menyiapkan…"} ({job?.pct ?? 0}%) — jangan tutup tab ini.
                  </p>
                  <div style={{ height: 6, background: "var(--border)", borderRadius: 3, overflow: "hidden", maxWidth: 420 }}>
                    <div style={{ width: `${job?.pct ?? 0}%`, height: "100%", background: "var(--accent)", transition: "width .4s" }} />
                  </div>
                </div>
              ) : null}

              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
                <button
                  type="button"
                  className="p"
                  disabled={busy || !state.can_write || !state.can_apply}
                  onClick={() => void run()}
                >
                  {busy ? "mengerjakan…" : ready ? "Perbaiki / terapkan ulang" : "Aktifkan Bedrock"}
                </button>
                {!state.can_write ? <span className="hint">akses Anda hanya baca di server ini</span> : null}
                {state.can_write && !state.can_apply ? (
                  <span className="hint">port Bedrock belum tersedia — minta admin menambah alokasi port di node</span>
                ) : null}
              </div>

              {job?.status === "failed" && job.error ? (
                <p className="hint" style={{ color: "var(--bad)", marginBottom: 0 }}>
                  {job.error}
                </p>
              ) : null}
            </>
          )}
        </div>
      </Panel>

      {state.supported ? (
        <Panel title="Rincian" sub="untuk admin">
          <div className="pad">
            <table className="tbl" style={{ width: "100%", maxWidth: 680 }}>
              <tbody>
                <tr>
                  <td className="hint">Port Bedrock (internal)</td>
                  <td className="mono">{state.internalPort ?? "belum dialokasikan"}</td>
                </tr>
                <tr>
                  <td className="hint">Port publik (NAT)</td>
                  <td className="mono">{state.publicPort ?? "sama dengan internal"}</td>
                </tr>
                <tr>
                  <td className="hint">Advertise</td>
                  <td className="mono">{state.values["bedrock.signaling.advertise-addresses"] ?? "—"}</td>
                </tr>
                <tr>
                  <td className="hint">Transport</td>
                  <td className="mono">{state.values["bedrock.transport"] ?? "—"}</td>
                </tr>
                <tr>
                  <td className="hint">Bind address</td>
                  <td className="mono">{state.values["bedrock.address"] ?? "—"}</td>
                </tr>
                <tr>
                  <td className="hint">Auth</td>
                  <td className="mono">{state.values["java.auth-type"] ?? state.values["remote.auth-type"] ?? "—"}</td>
                </tr>
                <tr>
                  <td className="hint">Config</td>
                  <td className="mono">{state.config ?? "belum ditulis Geyser"}</td>
                </tr>
                <tr>
                  <td className="hint">Jar</td>
                  <td className="mono">{state.jars.join(", ") || "—"}</td>
                </tr>
              </tbody>
            </table>
            <p className="hint" style={{ marginBottom: 0 }}>
              Kandidat alamat dicoba berurutan: {state.candidates.map((c) => `${c.host}:${c.port} (${c.from})`).join(" · ") || "—"}.
              Port {state.internalPort ?? "?"} TCP+UDP harus diteruskan di node/gateway.
            </p>
          </div>
        </Panel>
      ) : null}
      <span hidden data-slot={JOIN_SLOT} />
    </>
  );
}
