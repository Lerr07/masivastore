"use client";

// Tab Versi: ganti versi Minecraft. Operasi berat (backup world, unduh launcher,
// restart) — karena itu konfirmasi eksplisit dan hasil mentah ditampilkan.

import { useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import type { ServerRow } from "@/lib/types";

type Payload = { current?: string; versions?: string[] };

export function VersionTab({ row, onChanged }: { row: ServerRow; onChanged: () => void }) {
  const { confirm, ui } = useConfirmDialog();
  const url = `/api/server/${encodeURIComponent(row.id)}/versions`;
  const { data, error, loading, reload } = useFetch<Payload>(url);
  const { show } = useToast();

  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<string | null>(null);

  const versions = data?.versions ?? [];
  const chosen = target || data?.current || versions[0] || "";

  const apply = async () => {
    if (!chosen || busy) return;
    if (chosen === data?.current) return show("Server sudah di versi itu", "err");

    const ok = await confirm({
      title: `Ganti server ke versi ${chosen}?`,
      detail: `World dibackup dulu, launcher diunduh ulang, mod tanpa build untuk ${chosen} dinonaktifkan, server restart.`,
      confirmLabel: "Ganti versi",
    });
    if (!ok) return;

    setBusy(true);
    setOutput("memproses… (bisa 1-3 menit)");
    try {
      const res = await jpost<{ result?: unknown }>(`/api/server/${encodeURIComponent(row.id)}/version`, { mc: chosen });
      setOutput(JSON.stringify(res.result ?? res, null, 2));
      show(`versi: ${chosen}`);
      setTimeout(() => {
        reload();
        onChanged();
      }, 1500);
    } catch (e) {
      const msg = (e as Error).message;
      setOutput(`gagal: ${msg}`);
      show(`gagal: ${msg}`, "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    <Panel title="Ganti versi Minecraft">
      <div className="pad">
        {error ? <ErrorBanner message={`Versi tidak terbaca: ${error}`} onRetry={reload} /> : null}

        <p className="hint">
          Fabric: world dibackup dulu, launcher diunduh ulang, mod tanpa build untuk versi tujuan dipindah ke{" "}
          <code>mods-disabled-&lt;versi-lama&gt;</code>, lalu server dinyalakan. World dari versi lebih baru tidak bisa
          dibuka di versi lebih lama.
        </p>

        <div className="btns">
          <select
            aria-label="Versi Minecraft tujuan"
            value={chosen}
            onChange={(e) => setTarget(e.target.value)}
            disabled={loading || busy || versions.length === 0}
          >
            {versions.length === 0 ? <option value="">{loading ? "memuat…" : "tidak ada versi"}</option> : null}
            {versions.map((v) => (
              <option key={v} value={v}>
                {v}
                {v === data?.current ? " (aktif)" : ""}
              </option>
            ))}
          </select>
          <button type="button" className="p" onClick={() => void apply()} disabled={busy || !chosen}>
            {busy ? "Memproses…" : "Ganti versi"}
          </button>
          <span className="mut">sekarang: {data?.current ?? "?"}</span>
        </div>

        {output ? (
          <pre className="exec" style={{ marginTop: 12 }}>
            {output}
          </pre>
        ) : null}
      </div>
    </Panel>
      {ui}
    </>
  );
}
