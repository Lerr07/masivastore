"use client";

// Sewa server: klien memilih paket, mengirim pesanan, lalu statusnya dipantau di
// halaman yang sama. Provisioning tetap dijalankan panel (node dipilih otomatis).

import Link from "next/link";
import { useEffect, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";
import { PLANS, planById, rupiah } from "@/lib/plans";

type Order = {
  id: number;
  plan: string;
  server_name: string;
  loader: string;
  mc_version: string;
  status: "pending" | "provisioning" | "active" | "failed" | "rejected";
  error: string | null;
  created_at: string;
};

const STATUS_LABEL: Record<Order["status"], string> = {
  pending: "menunggu persetujuan",
  provisioning: "sedang dibuat",
  active: "aktif",
  failed: "gagal",
  rejected: "ditolak",
};

const STATUS_CLASS: Record<Order["status"], string> = {
  pending: "",
  provisioning: "",
  active: "ok",
  failed: "bad",
  rejected: "bad",
};

export default function OrderPage() {
  const { data, error, loading, reload } = useFetch<{ orders?: Order[]; balance?: number }>("/api/orders");
  const { show } = useToast();

  const [plan, setPlan] = useState("stone");
  const [name, setName] = useState("");
  const [loader, setLoader] = useState("fabric");
  const [mc, setMc] = useState("");
  const [showBedrock, setShowBedrock] = useState(false);

  // Versi diambil dari panel (/api/provision/versions) supaya klien melihat daftar
  // yang sama dengan wizard — bukan mengetik versi yang mungkin tidak ada.
  const versionsState = useFetch<{ versions?: string[] }>(
    `/api/provision/versions?software=${encodeURIComponent(loader)}`,
  );
  const versions = versionsState.data?.versions ?? [];

  useEffect(() => {
    if (!versions.length) return;
    if (!mc || !versions.includes(mc)) setMc(versions[0]);
  }, [versions, mc]);
  const [busy, setBusy] = useState(false);

  const orders = data?.orders ?? [];
  const balance = data?.balance;
  const selected = planById(plan) ?? PLANS[0];
  const shortBalance = typeof balance === "number" && balance < selected.price_idr;
  const open = orders.filter((o) => o.status === "pending" || o.status === "provisioning");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const res = await jpost<{ auto?: boolean }>("/api/orders", { plan, server_name: name, loader, mc_version: mc });
      show(res.auto ? "pesanan diproses — server sedang dibuat otomatis" : "pesanan terkirim — menunggu persetujuan pemilik");
      setName("");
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
          <h1>Sewa server</h1>
          <p>Pilih paket, kirim pesanan, server dibuatkan otomatis sesuai saldo</p>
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
          <Panel title="Pilih paket" sub="harga per bulan">
            <div className="pad" style={{ display: "grid", gap: 10 }}>
              {PLANS.map((p, idx) => (
                <label
                  key={p.id}
                  style={{
                    display: "flex",
                    gap: 10,
                    alignItems: "flex-start",
                    padding: "10px 12px",
                    border: `1px solid ${plan === p.id ? "var(--accent)" : "var(--line)"}`,
                    borderRadius: "var(--r-sm)",
                    background: plan === p.id ? "var(--accent-soft)" : "transparent",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="radio"
                    name="plan"
                    value={p.id}
                    checked={plan === p.id}
                    onChange={() => setPlan(p.id)}
                    style={{ marginTop: 3 }}
                  />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "baseline",
                        gap: 12,
                        flexWrap: "wrap",
                      }}
                    >
                      <b>
                        {idx + 1}. {p.name}
                      </b>
                      <b style={{ color: "var(--accent)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                        {rupiah(p.price_idr)}{" "}
                        <span className="mut" style={{ fontWeight: 400 }}>
                          /bulan
                        </span>
                      </b>
                    </span>
                    <span className="mut" style={{ display: "block", fontSize: 12.5, marginTop: 2 }}>
                      {p.heap_mb / 1024} GB RAM · {p.cpu_pct / 100} vCore ({p.cpu_pct}%) · {p.storage_gb} GB NVMe
                    </span>
                    <span className="mut" style={{ display: "block", fontSize: 12.5 }}>
                      {p.best}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </Panel>

          <Panel title="Detail server" sub={open.length ? "selesaikan pesanan yang berjalan dulu" : `${selected.name} · ${rupiah(selected.price_idr)} /bulan`}>
            <form className="pad" onSubmit={(e) => void submit(e)} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label className="login-field">
                <span>Nama server</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="mis. SMP Bareng"
                  minLength={3}
                  maxLength={32}
                  disabled={busy || open.length > 0}
                  required
                />
              </label>
              <label className="login-field">
                <span>Jenis server</span>
                <select value={loader} onChange={(e) => setLoader(e.target.value)} disabled={busy || open.length > 0}>
                  <option value="fabric">Fabric (mod)</option>
                  <option value="paper">Paper (plugin)</option>
                  <option value="purpur">Purpur (plugin, lebih banyak opsi)</option>
                  <option value="vanilla">Vanilla (tanpa mod/plugin)</option>
                  <option value="bedrock">Bedrock Dedicated (native, tanpa Java)</option>
                </select>
              </label>
              <label className="login-field">
                <span>Versi Minecraft</span>
                <select
                  value={mc}
                  onChange={(e) => setMc(e.target.value)}
                  disabled={busy || open.length > 0 || versionsState.loading || versions.length === 0}
                  required
                >
                  {versions.length === 0 ? (
                    <option value="">
                      {versionsState.loading ? "memuat versi…" : versionsState.error ? `gagal: ${versionsState.error}` : "tidak ada versi"}
                    </option>
                  ) : null}
                  {versions.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              {shortBalance ? (
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--bad)" }}>
                  Saldo aktif ({rupiah(balance)}) kurang untuk paket {selected.name} ({rupiah(selected.price_idr)}).{" "}
                  <Link href="/billing">Isi saldo dulu</Link>.
                </p>
              ) : null}
              <div className="btns">
                <button type="submit" className="p" disabled={busy || open.length > 0 || !name.trim()}>
                  {busy ? "mengirim…" : `Kirim pesanan (${rupiah(selected.price_idr)})`}
                </button>
              </div>
              <p className="hint" style={{ margin: 0 }}>
                Saldo dipotong otomatis sesuai harga paket saat memesan. Setelah server selesai dibuat, server langsung
                muncul di menu Servers.
              </p>
            </form>
          </Panel>
        </div>

        <aside className="det-side" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {typeof balance === "number" ? (
            <Panel title="Saldo aktif">
              <div className="pad">
                <div style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: "tabular-nums", letterSpacing: "-0.01em" }}>
                  {rupiah(balance)}
                </div>
                <p className="mut" style={{ margin: "4px 0 0", fontSize: 12.5 }}>
                  Paket dipilih: {selected.name} ({rupiah(selected.price_idr)} /bulan).{" "}
                  <Link href="/billing">Top-up saldo</Link>
                </p>
              </div>
            </Panel>
          ) : null}

          <Panel title="Pesanan saya" sub={`${orders.length} pesanan`}>
            {orders.length === 0 ? (
              <div className="pad">
                <span className="mut">{loading ? "memuat…" : "Belum ada pesanan."}</span>
              </div>
            ) : (
              <ul className="list">
                {orders.map((o) => (
                  <li key={o.id}>
                    <div style={{ minWidth: 0 }}>
                      <b>{o.server_name}</b>
                      <div className="mut" style={{ fontSize: 11.5 }}>
                        {o.plan} · {o.loader} {o.mc_version}
                      </div>
                      {o.error ? (
                        <div style={{ fontSize: 11.5, color: "var(--bad)" }}>{o.error}</div>
                      ) : null}
                    </div>
                    <span className={`chip ${STATUS_CLASS[o.status]}`}>{STATUS_LABEL[o.status]}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
