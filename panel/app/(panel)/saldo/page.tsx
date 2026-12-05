"use client";

// Saldo: klien melihat saldo, mengajukan top-up (transfer manual → diverifikasi admin),
// dan memantau riwayatnya. Saldo dipakai otomatis saat memesan server.

import { useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";
import { PLANS } from "@/lib/plans";

type Topup = {
  id: number;
  amount: number;
  status: "pending" | "approved" | "rejected";
  note: string | null;
  created_at: string;
};

const rupiah = (n: number) => "Rp" + Math.round(n).toLocaleString("id-ID");

const STATUS_LABEL: Record<Topup["status"], string> = {
  pending: "menunggu verifikasi",
  approved: "diterima",
  rejected: "ditolak",
};

export default function SaldoPage() {
  const { data, error, loading, reload } = useFetch<{ balance?: number; topups?: Topup[] }>("/api/topups");
  const { show } = useToast();
  const [amount, setAmount] = useState(25000);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const balance = data?.balance ?? 0;
  const topups = data?.topups ?? [];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await jpost("/api/topups", { amount, note });
      show(`top-up ${rupiah(amount)} diajukan — menunggu verifikasi`);
      setNote("");
      reload();
    } catch (err) {
      show(`gagal: ${(err as Error).message}`, "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="ph">
        <div>
          <h1>Saldo</h1>
          <p>Isi saldo sekali, pesan server kapan saja tanpa menunggu admin</p>
        </div>
        <div className="act">
          <button type="button" onClick={reload} disabled={loading}>
            {loading ? "memuat…" : "Muat ulang"}
          </button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

      <div className="ptero">
        <div className="ptero-main" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Panel title="Isi saldo" sub="transfer manual, diverifikasi admin">
            <form className="pad" onSubmit={(e) => void submit(e)} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="btns">
                {[10000, 25000, 50000, 100000].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={amount === n ? "p" : undefined}
                    onClick={() => setAmount(n)}
                    disabled={busy}
                  >
                    {rupiah(n)}
                  </button>
                ))}
              </div>
              <label className="login-field">
                <span>Nominal (Rp10.000 – Rp2.000.000)</span>
                <input
                  type="number"
                  min={10000}
                  max={2000000}
                  step={5000}
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value) || 0)}
                  disabled={busy}
                  required
                />
              </label>
              <label className="login-field">
                <span>Catatan (opsional — mis. nama pengirim / jam transfer)</span>
                <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} disabled={busy} />
              </label>
              <div className="btns">
                <button type="submit" className="p" disabled={busy || amount < 10000}>
                  {busy ? "mengirim…" : "Ajukan top-up"}
                </button>
              </div>
              <p className="hint" style={{ margin: 0 }}>
                Transfer ke rekening admin, lalu ajukan di sini. Setelah admin memverifikasi, saldo langsung masuk dan
                bisa dipakai memesan server.
              </p>
            </form>
          </Panel>

          <Panel title="Riwayat top-up" sub={`${topups.length} permintaan`}>
            {topups.length === 0 ? (
              <div className="pad">
                <span className="mut">{loading ? "memuat…" : "Belum ada permintaan top-up."}</span>
              </div>
            ) : (
              <ul className="list">
                {topups.map((t) => (
                  <li key={t.id}>
                    <div style={{ minWidth: 0 }}>
                      <b>{rupiah(t.amount)}</b>
                      <div className="mut" style={{ fontSize: 11.5 }}>
                        #{t.id} · {new Date(t.created_at).toLocaleString("id-ID")}
                        {t.note ? ` · “${t.note}”` : ""}
                      </div>
                    </div>
                    <span className={`chip ${t.status === "approved" ? "ok" : t.status === "rejected" ? "bad" : ""}`}>
                      {STATUS_LABEL[t.status]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <aside className="det-side">
          <Panel title="Saldo aktif">
            <div className="pad">
              <div style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: "tabular-nums", letterSpacing: "-0.01em" }}>{rupiah(balance)}</div>
              <p className="mut" style={{ margin: "6px 0 0", fontSize: 12.5 }}>
                Dipakai otomatis saat memesan server.
              </p>
            </div>
          </Panel>

          <Panel title="Harga paket">
            <div className="pad">
              <dl className="kv">
                {PLANS.map((p) => (
                  <div key={p.id} style={{ display: "contents" }}>
                    <dt>{p.name}</dt>
                    <dd>{rupiah(p.price_idr)} /bulan</dd>
                  </div>
                ))}
              </dl>
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
