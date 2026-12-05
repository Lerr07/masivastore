"use client";

// Saldo masuk (owner): verifikasi top-up klien. Approve menambah saldo klien
// (tercatat di ledger), reject menutup permintaan tanpa mengubah saldo.

import { useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";

type Topup = {
  id: number;
  user_id: number;
  username?: string;
  amount: number;
  status: "pending" | "approved" | "rejected";
  note: string | null;
  created_at: string;
};

const rupiah = (n: number) => "Rp" + Math.round(n).toLocaleString("id-ID");

export default function TopupsPage() {
  const { data, error, loading, reload } = useFetch<{ topups?: Topup[] }>("/api/topups");
  const { show } = useToast();
  const [busy, setBusy] = useState<number | null>(null);

  const topups = data?.topups ?? [];
  const pending = topups.filter((t) => t.status === "pending");
  const history = topups.filter((t) => t.status !== "pending");

  const act = async (t: Topup, op: "approve" | "reject") => {
    if (busy) return;
    setBusy(t.id);
    try {
      const res = await jpost<{ balance?: number }>(`/api/topups/${t.id}`, { op });
      show(
        op === "approve"
          ? `${rupiah(t.amount)} masuk ke ${t.username ?? `uid ${t.user_id}`} (saldo ${rupiah(res.balance ?? 0)})`
          : `top-up #${t.id} ditolak`,
      );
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
          <h1>Saldo masuk</h1>
          <p>{loading ? "memuat…" : `${pending.length} menunggu verifikasi`}</p>
        </div>
        <div className="act">
          <button type="button" onClick={reload} disabled={loading}>
            {loading ? "memuat…" : "Muat ulang"}
          </button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

      <Panel title="Menunggu verifikasi" sub={pending.length ? "cek mutasi rekening sebelum menyetujui" : "tidak ada"}>
        {pending.length === 0 ? (
          <div className="pad">
            <span className="mut">Belum ada top-up masuk.</span>
          </div>
        ) : (
          <ul className="list">
            {pending.map((t) => (
              <li key={t.id}>
                <div style={{ minWidth: 0 }}>
                  <b>{rupiah(t.amount)}</b>
                  <div className="mut" style={{ fontSize: 11.5 }}>
                    #{t.id} · {t.username ?? `uid ${t.user_id}`} · {new Date(t.created_at).toLocaleString("id-ID")}
                  </div>
                  {t.note ? <div style={{ fontSize: 12.5 }}>“{t.note}”</div> : null}
                </div>
                <div className="btns">
                  <button type="button" className="p" disabled={busy !== null} onClick={() => void act(t, "approve")}>
                    {busy === t.id ? "…" : "Terima"}
                  </button>
                  <button type="button" className="d" disabled={busy !== null} onClick={() => void act(t, "reject")}>
                    Tolak
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Riwayat" sub={`${history.length} permintaan`}>
        {history.length === 0 ? (
          <div className="pad">
            <span className="mut">Belum ada riwayat.</span>
          </div>
        ) : (
          <ul className="list">
            {history.map((t) => (
              <li key={t.id}>
                <div style={{ minWidth: 0 }}>
                  <b>{rupiah(t.amount)}</b>
                  <div className="mut" style={{ fontSize: 11.5 }}>
                    #{t.id} · {t.username ?? `uid ${t.user_id}`}
                  </div>
                </div>
                <span className={`chip ${t.status === "approved" ? "ok" : "bad"}`}>{t.status}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
