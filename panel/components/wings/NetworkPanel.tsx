"use client";

// Tab Jaringan: alokasi port server (padanan "Network" Pterodactyl).
//
// Port utama tidak bisa dilepas; port tambahan diambil dari kolam node lalu
// dipetakan Wings ke container. Padanan NAT (public_port) diatur di kolam
// node (halaman Node), bukan di sini — di sini hanya dipilih & ditampilkan.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner, SkeletonLines } from "@/components/ui/States";
import { useToast } from "@/components/providers/ToastProvider";

type Alloc = { port: number; public_port: number | null; note: string | null; primary: boolean };
type Free = { port: number; public_port: number | null; note: string | null };
type Data = {
  allocations: Alloc[];
  free: Free[];
  node: string;
  can_manage: boolean;
  error?: string;
};

export function NetworkPanel({ uuid, address }: { uuid: string; address: string }) {
  const { show } = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<number | "">("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/wings/allocations?uuid=${encodeURIComponent(uuid)}`);
      const j = (await res.json().catch(() => ({}))) as Data;
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setData(j);
      if (!j.free.some((f) => f.port === pick)) setPick(j.free[0]?.port ?? "");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [uuid, pick]);

  useEffect(() => {
    void load();
    // `pick` sengaja tidak jadi dependensi: perubahan pilihan tidak perlu refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uuid]);

  const add = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/wings/allocations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uuid, port: pick === "" ? undefined : pick }),
      });
      const j = (await res.json().catch(() => ({}))) as Data;
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setData(j);
      show("port ditambahkan — berlaku setelah server di-start ulang");
      setPick("");
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const drop = async (port: number) => {
    if (!confirm(`Lepaskan port ${port} dari server ini? Port kembali ke kolam node.`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/wings/allocations?uuid=${encodeURIComponent(uuid)}&port=${port}`, {
        method: "DELETE",
      });
      const j = (await res.json().catch(() => ({}))) as Data;
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setData(j);
      show(`port ${port} dilepas`);
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={() => void load()} />;
  if (!data) return <SkeletonLines rows={3} />;

  return (
    <>
      <Panel title="Alokasi port" sub={`node ${data.node} · ${data.allocations.length} port`}>
        <div className="pad">
          <p className="hint" style={{ margin: "0 0 12px" }}>
            Alamat server: <span className="mono">{address}</span>. Port utama dipakai startup; port tambahan
            dipetakan ke container yang sama (mis. Bedrock/Geyser, voice chat, query).
          </p>
          <table className="tbl" style={{ width: "100%", maxWidth: 620 }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>Port</th>
                <th style={{ textAlign: "left" }}>Publik (NAT)</th>
                <th style={{ textAlign: "left" }}>Catatan</th>
                <th style={{ textAlign: "left" }}>Peran</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.allocations.map((a) => (
                <tr key={a.port}>
                  <td className="mono">{a.port}</td>
                  <td className="mono">{a.public_port ?? "—"}</td>
                  <td>{a.note ?? "—"}</td>
                  <td>{a.primary ? <span className="chip chipok">utama</span> : <span className="chip">tambahan</span>}</td>
                  <td>
                    {a.primary ? null : (
                      <button className="s" type="button" disabled={busy} onClick={() => void drop(a.port)}>
                        lepas
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {data.can_manage ? (
        <Panel title="Tambah alokasi" sub={`${data.free.length} port bebas di node ini`}>
          <div className="pad">
            {data.free.length === 0 ? (
              <p className="hint" style={{ margin: 0 }}>
                Kolam port node habis. Tambah alokasi baru di halaman <Link href="/node">Node</Link> → detail node →
                bagian alokasi.
              </p>
            ) : (
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
                <label>
                  <span className="hint" style={{ display: "block", marginBottom: 4 }}>
                    Port bebas
                  </span>
                  <select
                    value={pick === "" ? "" : pick}
                    onChange={(e) => setPick(e.target.value === "" ? "" : Number(e.target.value))}
                    style={{ minWidth: 220 }}
                  >
                    {data.free.map((f) => (
                      <option key={f.port} value={f.port}>
                        {f.port}
                        {f.public_port ? ` → publik ${f.public_port}` : ""}
                        {f.note ? ` · ${f.note}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="p" type="button" disabled={busy || pick === ""} onClick={() => void add()}>
                  {busy ? "menyimpan…" : "Tambah port"}
                </button>
              </div>
            )}
            <p className="hint" style={{ margin: "12px 0 0" }}>
              Padanan port publik (NAT) diatur di kolam node, bukan per server — mengubahnya di sini akan menggeser
              port yang diketik pemain untuk all server yang memakai alokasi itu.
            </p>
          </div>
        </Panel>
      ) : null}
    </>
  );
}
