"use client";

// Tab Resource: JVM heap (Xms/Xmx) + batas memori systemd.
// Ini tugas, bukan pandangan sekilas — karena itu tidak ditaruh di kolom kanan
// yang selalu terlihat (DESIGN.md "Detail view").

import { useState } from "react";
import { useServers } from "@/components/providers/ServersProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";
import { DASH, fmtNum } from "@/lib/format";
import type { ServerRow } from "@/lib/types";

type Payload = {
  service?: string;
  xms_mb?: number;
  heap_mb?: number;
  mem_total_mb?: number;
  mem_max_mb?: number;
  cpu_pct?: number;
  cores?: number;
  exec?: string;
};

const MIN_XMS = 128;
const MIN_XMX = 512;

export function ResourceTab({ row, onChanged }: { row: ServerRow; onChanged: () => void }) {
  const url = `/api/server/${encodeURIComponent(row.id)}/resources`;
  const { data, error, loading, reload } = useFetch<Payload>(url);
  const { role } = useServers();
  const { show } = useToast();

  const [editing, setEditing] = useState(false);
  const [xms, setXms] = useState(1024);
  const [xmx, setXmx] = useState(1024);
  // 0 = tanpa batas. 100% = 1 core, sama seperti game panel.
  const [cpu, setCpu] = useState(0);
  const [restart, setRestart] = useState(false);
  const [saving, setSaving] = useState(false);

  const running = data?.service === "active";

  const openEditor = () => {
    setXms(data?.xms_mb || data?.heap_mb || 1024);
    setXmx(data?.heap_mb || 1024);
    setCpu(data?.cpu_pct || 0);
    setRestart(running);
    setEditing(true);
  };

  const save = async () => {
    if (xmx < MIN_XMX) return show(`Xmx minimal ${MIN_XMX} MB`, "err");
    if (xms < MIN_XMS) return show(`Xms minimal ${MIN_XMS} MB`, "err");
    if (xms > xmx) return show("Xms tidak boleh lebih besar dari Xmx", "err");
    if (cpu !== 0 && cpu < 25) return show("CPU minimal 25% (0 = tanpa batas)", "err");

    setSaving(true);
    try {
      const res = await jpost<{ result?: { output?: string } }>(url, {
        xms_mb: xms,
        xmx_mb: xmx,
        cpu_pct: cpu,
        restart: restart && running,
      });
      show(res.result?.output || "RAM diperbarui");
      setEditing(false);
      reload();
      onChanged();
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title="Resource" sub={data?.service === "active" ? "berjalan" : "berhenti"}>
      <div className="pad">
        {error ? <ErrorBanner message={`Resource tidak terbaca: ${error}`} onRetry={reload} /> : null}

        {!editing ? (
          <>
            <dl className="kv">
              <dt>Xms</dt>
              <dd>{data?.xms_mb ? `${data.xms_mb} MB` : DASH}</dd>
              <dt>Xmx</dt>
              <dd>{data?.heap_mb ? `${data.heap_mb} MB` : DASH}</dd>
              {role === "owner" ? (
                <>
                  <dt>RAM node</dt>
                  <dd>{data?.mem_total_mb ? `${data.mem_total_mb} MB` : DASH}</dd>
                </>
              ) : null}
              <dt>Batas memori</dt>
              <dd>{data?.mem_max_mb ? `${data.mem_max_mb} MB (auto)` : "tanpa batas"}</dd>
              <dt>Jatah CPU</dt>
              <dd>
                {data?.cpu_pct
                  ? `${data.cpu_pct}% (≈ ${(data.cpu_pct / 100).toFixed(2).replace(".", ",")} core${role === "owner" ? ` dari ${data.cores ?? "?"}` : ""})`
                  : "tanpa batas"}
              </dd>
            </dl>

            {role === "owner" && data?.exec ? (
              <>
                <div className="arg-lbl">Argumen JVM</div>
                <pre className="exec">{data.exec}</pre>
              </>
            ) : null}

            {role === "owner" ? (
              <div className="btns" style={{ marginTop: 12 }}>
                <button type="button" onClick={openEditor} disabled={loading}>
                  Ubah RAM
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <div>
            <div className="set-grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="set">
                <label htmlFor="res-xms">Xms (MB)</label>
                <input
                  id="res-xms"
                  type="number"
                  min={MIN_XMS}
                  step={256}
                  value={xms}
                  onChange={(e) => setXms(Number(e.target.value) || 0)}
                />
              </div>
              <div className="set">
                <label htmlFor="res-cpu">Jatah CPU (%)</label>
                <input
                  id="res-cpu"
                  type="number"
                  min={0}
                  step={25}
                  value={cpu}
                  onChange={(e) => setCpu(Number(e.target.value) || 0)}
                />
              </div>
              <div className="set">
                <label htmlFor="res-xmx">Xmx (MB)</label>
                <input
                  id="res-xmx"
                  type="number"
                  min={MIN_XMX}
                  step={256}
                  value={xmx}
                  onChange={(e) => setXmx(Number(e.target.value) || 0)}
                />
              </div>
            </div>

            <label className="hint" style={{ display: "flex", gap: 7, alignItems: "center", margin: "10px 0 0" }}>
              <input
                type="checkbox"
                checked={restart && running}
                disabled={!running}
                onChange={(e) => setRestart(e.target.checked)}
              />
              restart sekarang
            </label>

            <div className="btns" style={{ marginTop: 10 }}>
              <button type="button" className="p" onClick={() => void save()} disabled={saving}>
                {saving ? "Menyimpan…" : "Terapkan"}
              </button>
              <button type="button" className="ghost" onClick={() => setEditing(false)} disabled={saving}>
                Batal
              </button>
            </div>

            <p className="hint" style={{ margin: "8px 0 0" }}>
              100% = 1 core penuh. 0 = tanpa batas. Boleh melebihi jumlah core
              (jatah 300% di node 2 core itu sah — CPU yang membagi waktunya).
            </p>
            <p className="hint" style={{ margin: "6px 0 0" }}>
              {running
                ? "Server berjalan — Xms/Xmx baru dipakai setelah restart."
                : "Server berhenti — nilai baru dipakai saat server dinyalakan."}
            </p>
          </div>
        )}

        <p className="hint" style={{ margin: "12px 0 0" }}>
          Batas memori diturunkan dari Xmx + {fmtNum(768)} MB untuk JVM dan OS.
        </p>
      </div>
    </Panel>
  );
}
