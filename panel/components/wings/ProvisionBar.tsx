"use client";

// Bilah provisioning server: satu-satunya tempat klien melihat alur
// installing → installing-geyser → configuring → starting → running.
// Saat `starting`, dialog eula.txt muncul (persetujuan eksplisit).

import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";

type Job = { id: number; kind: string; phase: string | null; pct: number; status: string; error: string | null };
type Prov = {
  status: string | null;
  error: string | null;
  geyser: boolean;
  job: Job | null;
  can_write?: boolean;
};

const STEPS = ["installing", "installing-geyser", "configuring", "starting", "running"] as const;
const ACTIVE = new Set(["installing", "installing-geyser", "configuring", "starting"]);

/**
 * Fase yang benar-benar sudah dilewati + fase aktif. Pada status `failed`,
 * `status` sendiri bukan nama fase — fase terakhir diambil dari `job.phase`
 * supaya bilah tidak mengklaim semua langkah selesai padahal gagal di tengah.
 */
function reached(status: string, geyser: boolean, phase: string | null | undefined) {
  const steps: string[] = STEPS.filter((s) => geyser || s !== "installing-geyser");
  const at = status === "failed" ? (steps.find((s) => (phase ?? "").startsWith(s)) ?? null) : status;
  const i = at ? steps.indexOf(at) : -1;
  const done = i < 0 ? [] : steps.slice(0, i + 1);
  return { steps, done, current: status === "failed" || i < 0 ? null : at };
}

export function ProvisionBar({
  uuid,
  name,
  canWrite,
  onRunning,
}: {
  uuid: string;
  name: string;
  canWrite: boolean;
  onRunning?: () => void;
}) {
  const { show } = useToast();
  const [prov, setProv] = useState<Prov | null>(null);
  const [askEula, setAskEula] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const dlgRef = useRef<HTMLDialogElement>(null);
  const wasActive = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/wings/provision?uuid=${encodeURIComponent(uuid)}`, { cache: "no-store" });
      if (!res.ok) return;
      const j = (await res.json()) as Prov;
      setProv(j);
    } catch {
      /* jaringan putus sesaat — tick berikutnya mencoba lagi */
    }
  }, [uuid]);

  useEffect(() => {
    void load();
  }, [load]);

  const status = prov?.status ?? null;
  const active = status !== null && status !== "running";

  // Polling hanya selama alur berjalan; `running` = selesai, tidak perlu poll lagi.
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void load(), 2000);
    return () => clearInterval(t);
  }, [active, load]);

  // Dialog EULA muncul sendiri begitu server mencapai tahap `starting`.
  useEffect(() => {
    if (status === "starting" && canWrite && !dismissed) setAskEula(true);
  }, [status, canWrite, dismissed]);

  useEffect(() => {
    const el = dlgRef.current;
    if (!el) return;
    if (askEula && !el.open) el.showModal();
    if (!askEula && el.open) el.close();
  }, [askEula]);

  // Server baru saja mencapai `running`: beri tahu pemanggil supaya data dimuat ulang.
  useEffect(() => {
    if (status === "running" && wasActive.current) onRunning?.();
    wasActive.current = ACTIVE.has(status ?? "");
  }, [status, onRunning]);

  const decide = async (action: "eula" | "retry") => {
    setBusy(true);
    try {
      const res = await fetch("/api/wings/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uuid, action }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      if (action === "eula") {
        setAskEula(false);
        show("eula.txt disetujui — server dinyalakan");
      } else {
        show("provisioning diulang");
      }
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  if (!prov || status === null || status === "running") return null;

  const job = prov.job;
  const pct = job?.pct ?? 0;
  const failed = status === "failed";
  const phase = job?.phase ?? status;
  const { steps, done, current } = reached(status, prov.geyser, job?.phase);

  return (
    <>
      <section className={`prov${failed ? " bad" : ""}`} aria-live="polite" aria-label="Status provisioning">
        <div className="prov-head">
          <span className={`chip ${failed ? "bad" : "p"}`}>{failed ? "gagal" : status}</span>
          <span className="prov-phase">{failed ? (prov.error ?? "provisioning gagal") : phase}</span>
          {!failed ? <span className="prov-pct">{pct}%</span> : null}
          {failed && canWrite ? (
            <button type="button" className="p" disabled={busy} onClick={() => void decide("retry")}>
              {busy ? "mengulang…" : "Ulangi provisioning"}
            </button>
          ) : null}
        </div>

        {!failed ? (
          <div className="meter prov-meter" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${pct}%` }} />
          </div>
        ) : null}

        <ol className="prov-steps">
          {steps.map((s) => {
            const did = done.includes(s);
            const on = s === current;
            return (
              <li key={s} className={on ? "on" : did ? "done" : ""}>
                <span className="dot" />
                {s}
              </li>
            );
          })}
        </ol>

        <div className="prov-log" aria-label="Keluaran provisioning">
          {done.map((s) => {
            const on = s === current;
            return (
              <div key={s} className={on ? "on" : ""}>
                <span className="prov-mark">{on ? "…" : "✓"}</span> {s}
                {on ? ` — ${phase.replace(`${s} — `, "")}` : ""}
              </div>
            );
          })}
          {failed ? (
            <div className="err">
              <span className="prov-mark">!</span> {prov.error}
            </div>
          ) : null}
        </div>

        {status === "starting" && canWrite ? (
          <div className="prov-foot">
            <span className="hint">
              {askEula ? "Dialog eula.txt terbuka — setujui untuk menyalakan server." : "Server menunggu persetujuan eula.txt."}
            </span>
            {!askEula ? (
              <button type="button" className="p" disabled={busy} onClick={() => { setDismissed(false); setAskEula(true); }}>
                Setujui eula.txt
              </button>
            ) : null}
          </div>
        ) : null}
        {status === "starting" && !canWrite ? (
          <p className="hint prov-foot">Menunggu pemilik server menyetujui eula.txt.</p>
        ) : null}
      </section>

      <dialog
        ref={dlgRef}
        className="dlg"
        aria-labelledby="eula-title"
        aria-describedby="eula-desc"
        onCancel={(e) => {
          e.preventDefault();
          setAskEula(false);
          setDismissed(true);
        }}
        onClose={() => setAskEula(false)}
      >
        <div className="dlg-body">
          <h2 className="dlg-title" id="eula-title">
            Setujui eula.txt — {name}
          </h2>
          <p id="eula-desc">
            Server sudah diunduh dan dikonfigurasi. Sebelum menyala, kamu harus menyetujui{" "}
            <a href="https://aka.ms/MinecraftEULA" target="_blank" rel="noreferrer">
              Minecraft End User License Agreement
            </a>
            . Panel menulis <span className="mono">eula=true</span> ke <span className="mono">eula.txt</span>, lalu menyalakan
            server sampai berstatus <b>running</b>.
          </p>
          <p className="dlg-note">
            Tanpa persetujuan, server tetap berhenti di tahap <span className="mono">starting</span> dan tidak bisa dipakai.
            Kamu bisa menyetujuinya nanti lewat bilah status di halaman server.
          </p>
        </div>
        <div className="dlg-acts">
          <button
            type="button"
            className="ghost"
            disabled={busy}
            onClick={() => {
              setAskEula(false);
              setDismissed(true);
            }}
          >
            Nanti dulu
          </button>
          <button type="button" className="p" disabled={busy} onClick={() => void decide("eula")}>
            {busy ? "menyalakan…" : "Setujui & nyalakan"}
          </button>
        </div>
      </dialog>
    </>
  );
}
