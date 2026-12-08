"use client";

// Billing: saldo klien, top-up (transfer manual → diverifikasi admin), dan
// mutasi saldo lengkap. Saldo dipakai otomatis saat memesan server.
// Saldo berjalan (balance_after) adalah angka resmi dari balance_ledger —
// mutasi tidak pernah dihitung ulang di klien.

import Link from "next/link";
import { useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorBanner } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";
import { ago } from "@/lib/format";
import { PLANS, rupiah } from "@/lib/plans";

type Topup = {
  id: number;
  amount: number;
  status: "pending" | "approved" | "rejected";
  note: string | null;
  created_at: string;
  decided_at?: string | null;
};

type Ledger = {
  id: number;
  delta: number;
  balance_after: number;
  ref: string | null;
  created_at: string;
};

const STATUS_LABEL: Record<Topup["status"], string> = {
  pending: "menunggu verifikasi",
  approved: "diterima",
  rejected: "ditolak",
};

const STATUS_CLASS: Record<Topup["status"], string> = {
  pending: "warn",
  approved: "ok",
  rejected: "bad",
};

// ref ledger: "topup#3" | "order:namaserver" | "refund:order#7" | null.
// Teks manusia, bukan kode mentah — kode tetap tampilkan sebagai teks kecil.
function ledgerLabel(l: Ledger): { title: string; sub: string } {
  const ref = l.ref ?? "";
  if (ref.startsWith("topup#")) return { title: "Top-up diteruskan", sub: ref };
  if (ref.startsWith("refund:")) return { title: "Pengembalian dana", sub: ref };
  if (ref.startsWith("order:")) return { title: `Sewa server — ${ref.slice(6)}`, sub: ref };
  return { title: "Mutasi saldo", sub: ref || "tanpa keterangan" };
}

export default function BillingPage() {
  const { data, error, loading, reload } =
    useFetch<{ balance?: number; topups?: Topup[]; ledger?: Ledger[] }>("/api/topups");
  const { show } = useToast();
  const [amount, setAmount] = useState(25000);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const balance = data?.balance ?? 0;
  const topups = data?.topups ?? [];
  const ledger = data?.ledger ?? [];
  const pendingCount = topups.filter((t) => t.status === "pending").length;
  const pendingTotal = topups
    .filter((t) => t.status === "pending")
    .reduce((s, t) => s + t.amount, 0);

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
          <h1>Billing</h1>
          <p>Saldo, top-up, dan mutasi — satu tempat</p>
        </div>
        <div className="act">
          <button type="button" onClick={reload} disabled={loading}>
            {loading ? "memuat…" : "Muat ulang"}
          </button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

      <div className="b-stats">
        <div className="b-stat">
          <span>Saldo aktif</span>
          <b>{loading ? "…" : rupiah(balance)}</b>
          <small>Dipakai otomatis saat memesan server</small>
        </div>
        <div className="b-stat">
          <span>Menunggu verifikasi</span>
          <b>{loading ? "…" : rupiah(pendingTotal)}</b>
          <small>
            {pendingCount > 0
              ? `${pendingCount} permintaan — masuk setelah admin memeriksa transfer`
              : "tidak ada permintaan tertunda"}
          </small>
        </div>
        <div className="b-stat">
          <span>Paket termurah</span>
          <b>{rupiah(Math.min(...PLANS.map((p) => p.price_idr)))}/bln</b>
          <small>9 paket, dari uji coba sampai max</small>
        </div>
      </div>

      <div className="ptero">
        <div className="ptero-main" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Panel title="Isi saldo" sub="transfer manual, diverifikasi admin">
            <form
              className="pad b-form"
              onSubmit={(e) => void submit(e)}
              aria-label="Formulir top-up saldo"
            >
              <div className="btns" role="group" aria-label="Nominal cepat">
                {[10000, 25000, 50000, 100000].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={amount === n ? "p" : undefined}
                    aria-pressed={amount === n}
                    onClick={() => setAmount(n)}
                    disabled={busy}
                  >
                    {rupiah(n)}
                  </button>
                ))}
              </div>

              <label className="login-field">
                <span>Nominal lain (Rp10.000 – Rp2.000.000)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={10000}
                  max={2000000}
                  step={5000}
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value) || 0)}
                  disabled={busy}
                  required
                  aria-describedby="bill-amt-hint"
                />
                <span className="hint" id="bill-amt-hint" style={{ margin: 0 }}>
                  {amount >= 10000 && amount <= 2000000
                    ? `Anda akan mengajukan top-up ${rupiah(amount)}.`
                    : "Nominal harus antara Rp10.000 dan Rp2.000.000, kelipatan Rp5.000."}
                </span>
              </label>

              <label className="login-field">
                <span>Catatan (opsional — mis. nama pengirim / jam transfer)</span>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={200}
                  disabled={busy}
                  placeholder="Mis. transfer BCA atas nama Anda, jam 14.20"
                />
              </label>

              <div className="btns">
                <button
                  type="submit"
                  className="p"
                  disabled={busy || amount < 10000 || amount > 2000000}
                >
                  {busy ? "mengirim…" : `Ajukan top-up ${rupiah(amount)}`}
                </button>
                <span className="mut" aria-live="polite">
                  {pendingCount >= 3
                    ? "Maksimal 3 permintaan menunggu sekaligus — tunggu verifikasi dulu."
                    : `${pendingCount} dari 3 permintaan menunggu`}
                </span>
              </div>

              <p className="hint" style={{ margin: 0 }}>
                Transfer ke rekening admin, lalu ajukan di sini. Setelah admin memverifikasi, saldo
                langsung masuk dan bisa dipakai memesan server. Punya server aktif?{" "}
                <Link href="/servers">lihat daftar server Anda</Link>.
              </p>
            </form>
          </Panel>

          <Panel title="Riwayat top-up" sub={`${topups.length} permintaan`}>
            {topups.length === 0 ? (
              loading ? (
                <div className="pad">
                  <span className="mut">memuat…</span>
                </div>
              ) : (
                <EmptyState
                  title="Belum ada permintaan top-up"
                  message="Pengajuan pertama Anda akan muncul di sini dengan statusnya — menunggu verifikasi, diterima, atau ditolak."
                />
              )
            ) : (
              <ul className="list b-list">
                {topups.map((t) => {
                  const lbl = ledgerLabel({ id: t.id, delta: t.amount, balance_after: 0, ref: `topup#${t.id}`, created_at: t.created_at });
                  return (
                    <li key={t.id}>
                      <div className="b-row">
                        <b className="b-amt">{rupiah(t.amount)}</b>
                        <span className="mut b-meta">
                          #{t.id} · {ago(t.created_at)}
                          {t.note ? ` · “${t.note}”` : ""}
                          {t.status === "approved" && t.decided_at
                            ? ` · ${STATUS_LABEL[t.status]} ${ago(t.decided_at)}`
                            : ""}
                        </span>
                        <span className="sr-only">{lbl.title}</span>
                      </div>
                      <span className={`chip ${STATUS_CLASS[t.status]}`}>{STATUS_LABEL[t.status]}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel title="Mutasi saldo" sub="semua gerakan uang, terbaru dulu">
            {ledger.length === 0 ? (
              loading ? (
                <div className="pad">
                  <span className="mut">memuat…</span>
                </div>
              ) : (
                <EmptyState
                  title="Belum ada mutasi"
                  message="Top-up yang diterima, potongan sewa server, dan pengembalian dana akan tercatat di sini beserta saldo setelahnya."
                />
              )
            ) : (
              <ul className="list b-list">
                {ledger.map((l) => {
                  const lbl = ledgerLabel(l);
                  const neg = l.delta < 0;
                  return (
                    <li key={l.id}>
                      <div className="b-row">
                        <b>{lbl.title}</b>
                        <span className="mut b-meta">
                          {ago(l.created_at)} · {lbl.sub}
                        </span>
                      </div>
                      <span className="b-num">
                        <span className={neg ? "b-delta neg" : "b-delta pos"}>
                          {neg ? "−" : "+"}
                          {rupiah(Math.abs(l.delta))}
                        </span>
                        <span className="mut b-bal">saldo {rupiah(l.balance_after)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>

        <aside className="det-side">
          <Panel title="Harga paket" sub="per bulan, dipotong dari saldo">
            <div className="pad">
              <dl className="kv">
                {PLANS.map((p) => (
                  <div key={p.id} style={{ display: "contents" }}>
                    <dt>{p.name}</dt>
                    <dd>{rupiah(p.price_idr)}</dd>
                  </div>
                ))}
              </dl>
              <p className="hint" style={{ margin: "12px 0 0" }}>
                Saldo dipotong sekali saat pesanan dibuat. Provisioning gagal? Dana dikembalikan
                otomatis dan tercatat sebagai mutasi pengembalian.
              </p>
            </div>
          </Panel>

          <Panel title="Cara kerja">
            <div className="pad">
              <ol className="b-steps">
                <li>
                  <b>1.</b> Transfer ke rekening admin.
                </li>
                <li>
                  <b>2.</b> Ajukan top-up di formulir, sertakan nama pengirim dan jam transfer.
                </li>
                <li>
                  <b>3.</b> Admin memeriksa mutasi rekening, lalu saldo masuk ke akun Anda.
                </li>
                <li>
                  <b>4.</b> Pesan server dari halaman sewa — saldo dipotong otomatis.
                </li>
              </ol>
              <p className="hint" style={{ margin: "12px 0 0" }}>
                Minimal Rp10.000, maksimal Rp2.000.000 per permintaan. Maksimal 3 permintaan
                menunggu verifikasi sekaligus.
              </p>
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
