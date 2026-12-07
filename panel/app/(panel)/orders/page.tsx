"use client";

// Pesanan masuk (owner): setujui → node dipilih otomatis + provisioning jalan;
// tolak → pesanan ditutup. Status provisioning disinkronkan oleh server saat dibaca.

import { useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";
import { ago } from "@/lib/format";
import { planById, rupiah } from "@/lib/plans";

type Order = {
  id: number;
  user_id: number;
  username?: string;
  plan: string;
  server_name: string;
  loader: string;
  mc_version: string;
  status: "pending" | "provisioning" | "active" | "failed" | "rejected";
  note: string | null;
  error: string | null;
  job_id: number | null;
  server_id: string | null;
  created_at: string;
};

const STATUS_LABEL: Record<Order["status"], string> = {
  pending: "menunggu",
  provisioning: "dibuat…",
  active: "aktif",
  failed: "gagal",
  rejected: "ditolak",
};

function planLabel(o: Order): string {
  const p = planById(o.plan);
  return p ? `${p.name} · ${rupiah(p.price_idr)}` : o.plan;
}

export default function OrdersPage() {
  const { data, error, loading, reload } = useFetch<{ orders?: Order[] }>("/api/orders");
  const { show } = useToast();
  const [busy, setBusy] = useState<number | null>(null);

  const orders = (data?.orders ?? []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
  const pending = orders.filter((o) => o.status === "pending");
  const others = orders.filter((o) => o.status !== "pending");
  const failed = others.filter((o) => o.status === "failed");
  const failedByError = new Map<string, number>();
  for (const o of failed) {
    const k = o.error ?? "provisioning gagal";
    failedByError.set(k, (failedByError.get(k) ?? 0) + 1);
  }

  const act = async (o: Order, op: "approve" | "reject") => {
    if (busy) return;
    setBusy(o.id);
    try {
      const res = await jpost<{ host?: string; jobId?: number }>(`/api/orders/${o.id}`, { op });
      show(op === "approve" ? `diterima — provisioning di ${res.host} (job #${res.jobId})` : `pesanan #${o.id} ditolak`);
      reload();
    } catch (err) {
      show(`gagal: ${(err as Error).message}`, "err");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="ph">
        <div>
          <h1>Pesanan</h1>
          <p>{loading ? "memuat…" : `${pending.length} menunggu · ${orders.length} total`}</p>
        </div>
        <div className="act">
          <button type="button" onClick={reload} disabled={loading}>
            {loading ? "memuat…" : "Muat ulang"}
          </button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

      <Panel title="Menunggu persetujuan" sub={pending.length ? "server dibuat otomatis setelah disetujui" : "tidak ada"}>
        {pending.length === 0 ? (
          <div className="pad">
            <span className="mut">Belum ada pesanan masuk.</span>
          </div>
        ) : (
          <ul className="list">
            {pending.map((o) => (
              <li key={o.id} style={{ alignItems: "flex-start" }}>
                <div style={{ minWidth: 0 }}>
                  <b>{o.server_name}</b>
                  <div className="mut" style={{ fontSize: 11.5 }}>
                    #{o.id} · {planLabel(o)} · {o.loader} {o.mc_version} · {ago(o.created_at)} · pemesan: {o.username ?? `uid ${o.user_id}`}
                  </div>
                  {o.note ? <div style={{ fontSize: 12.5 }}>“{o.note}”</div> : null}
                </div>
                <div className="btns">
                  <button type="button" className="p" disabled={busy !== null} onClick={() => void act(o, "approve")}>
                    {busy === o.id ? "…" : "Setujui & buat"}
                  </button>
                  <button type="button" className="d" disabled={busy !== null} onClick={() => void act(o, "reject")}>
                    Tolak
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {failed.length > 1 ? (
        <div className="banner err" role="status">
          <span>
            {failed.length} pesanan gagal dibuat
            {failedByError.size === 1
              ? ` — semuanya ${[...failedByError.keys()][0]}.`
              : ""}{" "}
            Saldo gagal selalu dikembalikan otomatis.
          </span>
        </div>
      ) : null}

      <Panel title="Riwayat" sub={`${others.length} pesanan`}>
        {others.length === 0 ? (
          <div className="pad">
            <span className="mut">Belum ada riwayat.</span>
          </div>
        ) : (
          <ul className="list">
            {others.map((o) => (
              <li key={o.id}>
                <div style={{ minWidth: 0 }}>
                  <b>{o.server_name}</b>
                  <div className="mut" style={{ fontSize: 11.5 }}>
                    #{o.id} · {planLabel(o)} · {ago(o.created_at)} · {o.username ?? `uid ${o.user_id}`}
                    {o.server_id ? ` · server ${o.server_id}` : ""}
                  </div>
                  {o.error ? (
                    <div style={{ fontSize: 11.5, color: "var(--bad)" }}>
                      {o.error} · saldo sudah dikembalikan
                    </div>
                  ) : null}
                </div>
                <span className={`chip ${o.status === "active" ? "ok" : o.status === "failed" || o.status === "rejected" ? "bad" : ""}`}>
                  {STATUS_LABEL[o.status]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
