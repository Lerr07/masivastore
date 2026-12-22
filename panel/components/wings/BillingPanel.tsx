"use client";

// Billing: satu halaman untuk klien (saldo, sewa, perpanjang) dan admin
// (setujui top-up/pesanan, atur harga paket, sesuaikan saldo).
// Operasi admin pindah ke tab "Kelola" supaya permukaan klien tidak tertutup antrean.

import { useCallback, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import { useConfirmDialog, usePromptDialog } from "@/components/ui/ConfirmDialog";

type Plan = { id: string; name: string; ram_mb: number; cpu_pct: number; storage_gb: number; slots: number; price_idr: number; best: string; active: number };

/** RAM paket disimpan dalam MB (mesin butuh MB) tapi dibaca manusia dalam GB. */
const gb = (mb: number) => `${(mb / 1024).toLocaleString("id-ID", { maximumFractionDigits: 2 })} GB`;

// Ikon baris spesifikasi: garis 1,6px seperti ikon panel lain, bukan emoji.
const SPEC_ICONS = {
  cpu: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9.5 9.5h5v5h-5zM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" /></svg>,
  ram: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="10" rx="1.5" /><path d="M7 17v2M12 17v2M17 17v2M7 10h2M11 10h2M15 10h2" /></svg>,
  disk: <svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="6.5" rx="7" ry="2.5" /><path d="M5 6.5v11c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-11M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" /></svg>,
  slot: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3" /><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5M16 5.5a2.8 2.8 0 0 1 0 5.4M17 14c2.4.4 4 2.3 4 5" /></svg>,
} as const;
type Sub = { server_uuid: string; server_name?: string; user_id?: number; plan_id: string | null; price_idr: number; period_end: string | null; status: string; grace_end: string | null };
type Topup = { id: number; user_id: number; username?: string; amount: number; note?: string | null; status: string; created_at: string };
type Order = { id: number; user_id: number; username?: string; plan: string; server_name: string; loader: string; mc_version: string; status: string; error: string | null; geyser?: number | boolean; created_at: string };
type Ledger = { delta: number; balance_after: number; ref: string | null; created_at: string };
type UserRow = { id: number; username: string; name: string; role: string; balance: number };
type Me = { balance: number; ledger: Ledger[]; subscriptions: Sub[]; topups: Topup[]; orders: Order[]; plans: Plan[]; role: string };
type NodeRow = { id: number; name: string; fqdn: string; location_id: number | null };
type Admin = {
  subscriptions: Sub[];
  orders: Order[];
  topups: Topup[];
  plans: Plan[];
  users: UserRow[];
  nodes: NodeRow[];
  default_node_id: number;
};

type TabKey = "langganan" | "saldo" | "mutasi" | "riwayat" | "kelola";

const LOADERS: [string, string][] = [
  ["paper", "Paper (Java)"],
  ["vanilla", "Vanilla (Java)"],
  ["fabric", "Fabric (Java, mod)"],
  ["purpur", "Purpur (Java)"],
  ["forge", "Forge (Java)"],
  ["bedrock", "Bedrock"],
];

const rp = (n: number) => "Rp " + Math.round(n).toLocaleString("id-ID");
const tgl = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
const STATUS_LABEL: Record<string, string> = {
  active: "aktif",
  grace: "masa tenggang",
  suspended: "ditangguhkan",
  unpaid: "belum ditagih",
  pending: "menunggu",
  approved: "disetujui",
  rejected: "ditolak",
  failed: "gagal",
  cancelled: "dibatalkan",
};
const STATUS_CHIP: Record<string, string> = {
  active: "chip ok",
  approved: "chip ok",
  grace: "chip p",
  pending: "chip",
  unpaid: "chip",
  suspended: "chip bad",
  rejected: "chip bad",
  failed: "chip bad",
  cancelled: "chip",
};
// Ref ledger ditulis mesin (`order#33:3333`, `topup#12`, `renew:<uuid>`).
// Klien tidak perlu membaca id mentah; cukup tahu ini apa.
const refLabel = (ref: string | null) => {
  if (!ref) return "";
  const [kind, rest = ""] = ref.split(":");
  const n = rest.replace(/^#/, "");
  if (kind.startsWith("order#")) return `Pesanan ${kind.slice(6)}${rest ? ` · ${rest}` : ""}`;
  if (kind.startsWith("topup#")) return `Top-up ${kind.slice(6)}`;
  if (kind === "renew") return "Perpanjang";
  return ref;
};
const roleLabel = (r: string) => (r === "owner" ? "pemilik" : "anggota");
const statusChip = (s: string) => STATUS_CHIP[s] ?? "chip";
const statusLabel = (s: string) => STATUS_LABEL[s] ?? s;
const loaderLabel = (l: string) => LOADERS.find((x) => x[0] === l)?.[1] ?? l;

// Tujuan transfer diisi lewat env (mis. "BCA 1234567890 a.n. Farrel"); kosong = pakai tautan WA admin.
const ADMIN_WA = (process.env.NEXT_PUBLIC_ADMIN_WA ?? "").replace(/\D/g, "");
const PAY_INFO = process.env.NEXT_PUBLIC_PAYMENT_INFO ?? "";

async function jpost(url: string, body?: unknown, method = "POST") {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j;
}

export default function BillingPanel() {
  const [me, setMe] = useState<Me | null>(null);
  const [adm, setAdm] = useState<Admin | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, ui: confirmUi } = useConfirmDialog();
  const { prompt, ui: promptUi } = usePromptDialog();
  // Cari klien di panel admin (F19). Daftar bisa ratusan baris; tanpa filter,
  // menyesuaikan saldo satu orang berarti menggulir.
  const [userQ, setUserQ] = useState("");

  // form klien
  const [amount, setAmount] = useState("20000");
  const [note, setNote] = useState("");
  const [plan, setPlan] = useState("");
  const [srvName, setSrvName] = useState("");
  const [loader, setLoader] = useState("paper");
  const [mcver, setMcver] = useState("");
  const [bedrock, setBedrock] = useState(false);
  const [versions, setVersions] = useState<string[]>([]);
  const [tab, setTab] = useState<TabKey>("langganan");
  // Node tujuan per pesanan (admin memilih sebelum menyetujui). Kosong = node default.
  const [orderNode, setOrderNode] = useState<Record<number, string>>({});
  // Nominal penyesuaian saldo per klien (input terkendali, bukan DOM mentah).
  const [adj, setAdj] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/billing", { cache: "no-store" });
      const j = (await r.json()) as Me & { error?: string };
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      setMe(j);
      if (!plan && j.plans[0]) setPlan(j.plans[0].id);
      setAdm(null);
      setErr(null);
      if (j.role === "owner") {
        const a = await fetch("/api/billing/admin", { cache: "no-store" });
        if (a.ok) setAdm((await a.json()) as Admin);
        else setErr("Data admin gagal dimuat — muat ulang halaman.");
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, [plan]);

  useEffect(() => {
    void load();
  }, [load]);

  // Dropdown versi: daftar diambil dari API (bukan isian bebas) supaya tidak ada
  // pesanan dengan versi yang tidak ada. Loader dikirim apa adanya (fabric,
  // forge, …) — route versi tahu sumber daftarnya, jadi panel tidak perlu
  // menyebut server Fabric sebagai "vanilla".
  useEffect(() => {
    const software = loader;
    let alive = true;
    setVersions([]);
    fetch(`/api/wings/versions?software=${software}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { versions?: string[] }) => {
        if (!alive) return;
        const v = Array.isArray(j.versions) ? j.versions : [];
        setVersions(v);
        setMcver((cur) => (v.includes(cur) ? cur : (v[0] ?? "")));
      })
      .catch(() => {
        if (alive) setVersions([]);
      });
    return () => {
      alive = false;
    };
  }, [loader]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (err && !me) {
    return (
      <div className="banner bad" role="alert">
        {err}{" "}
        <button type="button" className="btn ghost" onClick={() => void load()}>
          Coba lagi
        </button>
      </div>
    );
  }
  if (!me) {
    // Skeleton, bukan "Memuat…" polos: paint pertama tidak melompat saat data tiba.
    return (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Memuat data billing…</span>
        <div className="skel" style={{ width: 120, height: 22, marginBottom: 18 }} />
        <div className="panel">
          <div className="pad">
            {[92, 74, 86, 64].map((w) => (
              <div key={w} className="skel" style={{ width: `${w}%`, marginBottom: 12 }} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const isAdmin = me.role === "owner";
  const pendingTopups = (adm?.topups ?? []).filter((t) => t.status === "pending");
  const pendingOrders = (adm?.orders ?? []).filter((o) => o.status === "pending");
  const pendingCount = pendingTopups.length + pendingOrders.length;
  const nameOf = (uid: number) => adm?.users.find((u) => u.id === uid)?.username ?? `#${uid}`;
  const planName = (id: string | null) =>
    id ? me.plans.find((p) => p.id === id)?.name ?? adm?.plans.find((p) => p.id === id)?.name ?? id : "—";
  const planPrice = (id: string) => me.plans.find((p) => p.id === id)?.price_idr ?? 0;
  // Label node untuk pesan hasil: pilihan eksplisit, atau nama node default.
  const nodeLabel = (v?: string) => {
    const nodes = adm?.nodes ?? [];
    const id = v ? Number(v) : adm?.default_node_id;
    return nodes.find((n) => n.id === id)?.name ?? `node ${id ?? "?"}`;
  };

  const tabsDef: [TabKey, string][] = [
    ["langganan", "Langganan"],
    ["saldo", "Isi saldo"],
    ["mutasi", "Mutasi saldo"],
    ["riwayat", "Riwayat pesanan"],
  ];
  if (isAdmin) tabsDef.push(["kelola", `Kelola${pendingCount ? ` (${pendingCount})` : ""}`]);

  const onTabKey = (e: ReactKeyboardEvent<HTMLButtonElement>, i: number) => {
    let n = -1;
    if (e.key === "ArrowRight") n = (i + 1) % tabsDef.length;
    else if (e.key === "ArrowLeft") n = (i - 1 + tabsDef.length) % tabsDef.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = tabsDef.length - 1;
    if (n < 0) return;
    e.preventDefault();
    setTab(tabsDef[n][0]);
    document.getElementById(`tab-${tabsDef[n][0]}`)?.focus();
  };

  return (
    <div>
      {confirmUi}
      {promptUi}
      <div className="ph">
        <div>
          <h1>Billing</h1>
        </div>
        <div className="act">
          <span className="chip">Saldo <b className="b-amt">{rp(me.balance)}</b></span>
        </div>
      </div>

      <div className="tabs" role="tablist" style={{ marginBottom: 12 }}>
        {tabsDef.map(([k, label], i) => (
          <button
            key={k}
            id={`tab-${k}`}
            type="button"
            role="tab"
            aria-selected={tab === k}
            aria-controls={`panel-${k}`}
            tabIndex={tab === k ? 0 : -1}
            className={tab === k ? "on" : ""}
            onClick={() => setTab(k)}
            onKeyDown={(e) => onTabKey(e, i)}
          >
            {label}
          </button>
        ))}
      </div>

      {err && <div className="banner bad" role="alert">{err}</div>}
      {msg && <div className="banner ok" role="status">{msg}</div>}

      {isAdmin && tab !== "kelola" && pendingCount > 0 && (
        <div className="banner ok" role="status">
          {pendingTopups.length} top-up · {pendingOrders.length} pesanan menunggu persetujuan.{" "}
          <button type="button" className="btn ghost" onClick={() => setTab("kelola")}>
            Buka Kelola
          </button>
        </div>
      )}

      <div id="panel-langganan" role="tabpanel" aria-labelledby="tab-langganan" hidden={tab !== "langganan"}>
        <div className="panel">
          <div className="ph2"><h2>Langganan saya</h2><span className="s">masa aktif 30 hari</span></div>
          {me.subscriptions.length === 0 && <div className="pad mut">Belum ada langganan. Pesan paket di bawah.</div>}
          {me.subscriptions.map((s) => {
            const kurang = s.price_idr > 0 && me.balance < s.price_idr;
            return (
              <div key={s.server_uuid} className="row">
                <div>
                  <Link href={`/servers/${s.server_uuid}`}>{s.server_name ?? `${s.server_uuid.slice(0, 8)}…`}</Link>
                  {s.plan_id ? ` · paket ${planName(s.plan_id)}` : ""}
                  <div className="mut">
                    {s.period_end ? `s/d ${tgl(s.period_end)} · ` : ""}
                    {s.price_idr ? `${rp(s.price_idr)}/bulan` : ""}
                    {s.status === "grace" && s.grace_end ? ` · tenggang s/d ${tgl(s.grace_end)}` : ""}
                    {kurang ? ` · saldo kurang ${rp(s.price_idr - me.balance)}` : ""}
                  </div>
                </div>
                <div className="btns">
                  <span className={statusChip(s.status)}>{statusLabel(s.status)}</span>
                  <button
                    className="btn p"
                    disabled={busy || kurang}
                    onClick={async () => {
                      const ok = await confirm({
                        title: `Perpanjang ${s.server_name ?? "server"} 30 hari?`,
                        detail: `Saldo terpotong ${rp(s.price_idr)} · sisa setelah bayar ${rp(me.balance - s.price_idr)}.`,
                        confirmLabel: "Ya, perpanjang",
                      });
                      if (ok) void act(() => jpost("/api/billing/renew", { uuid: s.server_uuid }), "Langganan diperpanjang 30 hari");
                    }}
                  >
                    Perpanjang
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <h2 className="sect-head">Sewa server baru</h2>
        <div className="plan-grid" role="radiogroup" aria-label="Pilih paket">
          {me.plans.map((p) => (
            <label key={p.id} className={`plan-card${plan === p.id ? " on" : ""}`}>
              <input
                type="radio"
                name="plan"
                className="sr-only"
                value={p.id}
                checked={plan === p.id}
                onChange={() => setPlan(p.id)}
              />
              <span className="plan-main">
                {/* Ikon = tekstur item Minecraft yang sama dengan nama paket. */}
                <img className="mod-ic plan-tex" src={`/plans/${p.id}.png`} alt="" aria-hidden="true" />
                <span className="plan-info">
                  <span className="plan-top">
                    <b className="plan-nm">{p.name}</b>
                    {plan === p.id && <span className="chip ok plan-chk">dipilih</span>}
                  </span>
                  <span className="plan-specs">
                    <span title="RAM">{SPEC_ICONS.ram}{gb(p.ram_mb)}</span>
                    <span title="CPU">{SPEC_ICONS.cpu}{p.cpu_pct}%</span>
                    <span title="Disk">{SPEC_ICONS.disk}{p.storage_gb} GB</span>
                    <span title="Slot">{SPEC_ICONS.slot}{p.slots} slot</span>
                  </span>
                  <span className="plan-price"><b>{rp(p.price_idr)}</b><span className="mut">/bln</span></span>
                </span>
              </span>
              <span className="plan-best">{p.best}</span>
            </label>
          ))}
        </div>
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="ph2"><h2>Detail server</h2></div>
          <div className="node-form b-form">
            <label className="field"><span>Nama server</span>
              <input value={srvName} onChange={(e) => setSrvName(e.target.value)} placeholder="nama servermu" maxLength={40} />
              {srvName.trim().length > 0 && srvName.trim().length < 3 && <span className="hint">minimal 3 karakter</span>}
            </label>
            <label className="field"><span>Jenis</span>
              <select value={loader} onChange={(e) => setLoader(e.target.value)}>
                {LOADERS.map(([v, label]) => (
                  <option key={v} value={v}>{label}</option>
                ))}
              </select>
            </label>
            <label className="field"><span>Versi MC</span>
              <select value={mcver} onChange={(e) => setMcver(e.target.value)} disabled={versions.length === 0}>
                {versions.length === 0 ? <option value="">memuat…</option> : null}
                {versions.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </label>
            {loader !== "bedrock" ? (
              <label className="srv-geyser">
                <input type="checkbox" checked={bedrock} onChange={(e) => setBedrock(e.target.checked)} />
                <span>
                  <b>Bedrock — Geyser + Floodgate</b>
                  <span className="hint" style={{ display: "block", margin: 0 }}>
                    Server Java bisa dimainkan dari Minecraft Bedrock. Panel menulis config.yml Geyser otomatis sebelum boot pertama.
                  </span>
                </span>
              </label>
            ) : null}
            <div className="btns">
              <button className="btn p" disabled={busy || !plan || srvName.trim().length < 3}
                onClick={() => act(() => jpost("/api/billing/orders", { plan, name: srvName, loader, mc_version: mcver, geyser: bedrock }), "Pesanan dikirim — menunggu persetujuan admin").then(() => { setSrvName(""); setBedrock(false); })}>
                Pesan paket
              </button>
              <span className="mut">
                {plan ? `${planName(plan)} · ${rp(planPrice(plan))}/bln` : "pilih paket"} · saldo {rp(me.balance)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div id="panel-saldo" role="tabpanel" aria-labelledby="tab-saldo" hidden={tab !== "saldo"}>
        <div className="panel">
          <div className="ph2"><h2>Isi saldo</h2><span className="s">transfer manual, lalu admin menyetujui</span></div>
          <div className="pad">
            {PAY_INFO ? (
              <p className="dlg-note" style={{ marginTop: 0, whiteSpace: "pre-line" }}>{PAY_INFO}</p>
            ) : (
              <p className="dlg-note" style={{ marginTop: 0 }}>
                Transfer ke rekening admin, tulis nominal dan catatan di bawah, lalu ajukan. Saldo masuk setelah admin menyetujui.
                {ADMIN_WA ? (
                  <>
                    {" "}
                    <a href={`https://wa.me/${ADMIN_WA}`} target="_blank" rel="noreferrer">Tanya nomor rekening via WhatsApp</a>.
                  </>
                ) : null}
              </p>
            )}
          </div>
          <div className="node-form b-form">
            <label className="field"><span>Nominal (Rp)</span>
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} min={1000} max={5000000} step={1000} />
              {Number(amount) > 5000000 && <span className="hint">maksimal Rp 5.000.000</span>}
            </label>
            <label className="field"><span>Catatan (opsional)</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="transfer BCA a.n. ..." />
            </label>
            <div className="btns">
              <button className="btn p" disabled={busy || Number(amount) < 1000 || Number(amount) > 5000000}
                onClick={() => act(() => jpost("/api/billing/topups", { amount: Number(amount), note }), "Permintaan top-up dikirim — tunggu persetujuan admin").then(() => setNote(""))}>
                Ajukan top-up
              </button>
            </div>
          </div>
          {me.topups.length > 0 && (
            <div className="list">
              {me.topups.map((t) => (
                <div key={t.id} className="row">
                  <div>{rp(t.amount)}<div className="mut">{tgl(t.created_at)}{t.note ? ` · ${t.note}` : ""}</div></div>
                  <div className="btns">
                    <span className={statusChip(t.status)}>{statusLabel(t.status)}</span>
                    {t.status === "pending" && (
                      <button className="btn ghost" disabled={busy} onClick={async () => {
                        if (await confirm({ title: `Batalkan top-up ${rp(t.amount)}?`, detail: "Permintaan ini hilang dari antrean admin. Saldo tidak berubah.", confirmLabel: "Ya, batalkan", destructive: true }))
                          void act(() => jpost(`/api/billing/topups/${t.id}`, undefined, "DELETE"), "Top-up dibatalkan");
                      }}>Batalkan</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div id="panel-mutasi" role="tabpanel" aria-labelledby="tab-mutasi" hidden={tab !== "mutasi"}>
        <div className="panel">
          <div className="ph2"><h2>Mutasi saldo</h2><span className="s">50 terakhir</span></div>
          {me.ledger.length === 0 && <div className="pad mut">Belum ada mutasi.</div>}
          <div className="list">
            {me.ledger.map((l, i) => (
              <div key={i} className="row">
                <div><b className={l.delta >= 0 ? "ok" : ""}>{l.delta >= 0 ? "+" : ""}{rp(l.delta)}</b> <span className="mut">{refLabel(l.ref)}</span><div className="mut">{tgl(l.created_at)}</div></div>
                <span className="mut">sisa {rp(l.balance_after)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div id="panel-riwayat" role="tabpanel" aria-labelledby="tab-riwayat" hidden={tab !== "riwayat"}>
        <div className="panel">
          <div className="ph2"><h2>Riwayat pesanan</h2></div>
          {me.orders.length === 0 ? <div className="pad mut">Belum ada pesanan.</div> : null}
          <div className="list">
            {me.orders.map((o) => (
              <div key={o.id} className="row">
                <div><b>{o.server_name}</b> <span className="mut">{planName(o.plan)} · {loaderLabel(o.loader)} {o.mc_version}</span>
                  <div className="mut">{tgl(o.created_at)}{o.error ? ` · ${o.error}` : ""}</div>
                </div>
                <div className="btns">
                  <span className={statusChip(o.status)}>{statusLabel(o.status)}</span>
                  {o.status === "pending" && (
                    <button className="btn ghost" disabled={busy} onClick={async () => {
                      if (await confirm({ title: `Batalkan pesanan ${o.server_name}?`, detail: "Pesanan hilang dari antrean admin. Saldo tidak dipotong.", confirmLabel: "Ya, batalkan", destructive: true }))
                        void act(() => jpost(`/api/billing/orders/${o.id}`, { action: "cancel" }, "POST"), "Pesanan dibatalkan");
                    }}>Batalkan</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Panel admin ops: hanya di tab Kelola, tetap di dalam gate isAdmin —
          kalau tidak, klien melihat harga modal. */}
      {isAdmin && (
        <div id="panel-kelola" role="tabpanel" aria-labelledby="tab-kelola" hidden={tab !== "kelola"}>
          <div className="panel">
            <div className="ph2"><h2>Menunggu persetujuan</h2>
              <span className="s">{pendingTopups.length} top-up · {pendingOrders.length} pesanan</span>
            </div>
            {pendingCount === 0 && <div className="pad mut">Tidak ada yang menunggu.</div>}
            {pendingTopups.map((t) => (
              <div key={`t${t.id}`} className="row">
                <div>
                  <b>Top-up {rp(t.amount)}</b> · {t.username ?? `#${t.user_id}`}
                  <div className="mut">{tgl(t.created_at)}</div>
                </div>
                <div className="btns">
                  <button className="btn p" disabled={busy} onClick={async () => {
                    if (await confirm({ title: `Setujui top-up ${rp(t.amount)}?`, detail: `Saldo ${t.username ?? `#${t.user_id}`} bertambah ${rp(t.amount)}. Tercatat di ledger.`, confirmLabel: "Ya, setujui" }))
                      void act(() => jpost(`/api/billing/topups/${t.id}`, { action: "approve" }), `Top-up ${rp(t.amount)} disetujui`);
                  }}>Setujui</button>
                  <button className="btn ghost" disabled={busy} onClick={async () => {
                    if (await confirm({ title: `Tolak top-up ${rp(t.amount)}?`, detail: `Permintaan ${t.username ?? `#${t.user_id}`} ditolak dan saldo tidak bertambah.`, confirmLabel: "Ya, tolak", destructive: true }))
                      void act(() => jpost(`/api/billing/topups/${t.id}`, { action: "reject" }), "Top-up ditolak");
                  }}>Tolak</button>
                </div>
              </div>
            ))}
            {pendingOrders.map((o) => (
              <div key={`o${o.id}`} className="row">
                <div>
                  <b>{o.server_name}</b> · paket {planName(o.plan)} · {loaderLabel(o.loader)} {o.mc_version}
                  {o.geyser ? <span className="chip p" style={{ marginLeft: 6, fontFamily: "var(--mono)", fontSize: 11 }}>+geyser</span> : null}
                  <div className="mut">{o.username ?? `#${o.user_id}`} · {tgl(o.created_at)}</div>
                </div>
                <div className="btns">
                  <select
                    aria-label={`Node untuk ${o.server_name}`}
                    value={orderNode[o.id] ?? ""}
                    onChange={(e) => setOrderNode((prev) => ({ ...prev, [o.id]: e.target.value }))}
                    disabled={busy}
                    className="mono"
                  >
                    <option value="">{(adm?.nodes ?? []).find((n) => n.id === adm?.default_node_id)?.name ?? "node default"} (default)</option>
                    {(adm?.nodes ?? []).map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name} — {n.fqdn}
                      </option>
                    ))}
                  </select>
                  <button
                    className="btn p"
                    disabled={busy}
                    onClick={async () => {
                      const node = nodeLabel(orderNode[o.id]);
                      const price = adm?.plans.find((p) => p.id === o.plan)?.price_idr ?? 0;
                      const ok = await confirm({
                        title: `Buat ${o.server_name} di ${node}?`,
                        detail: `Paket ${planName(o.plan)} · saldo ${o.username ?? `#${o.user_id}`} terpotong ${rp(price)}. Server langsung dibuat di ${node}.`,
                        confirmLabel: "Ya, setujui & buat",
                      });
                      if (ok)
                        void act(
                          () => jpost(`/api/billing/orders/${o.id}`, { action: "approve", node_id: orderNode[o.id] ? Number(orderNode[o.id]) : null }),
                          `Server ${o.server_name} dibuat di ${node}`,
                        );
                    }}
                  >
                    Setujui &amp; buat
                  </button>
                  <button className="btn ghost" disabled={busy} onClick={async () => {
                    const reason = await prompt({
                      title: `Tolak pesanan ${o.server_name}?`,
                      detail: "Alasan tampil di Riwayat pesanan klien. Saldo tidak dipotong.",
                      label: "Alasan penolakan",
                      placeholder: "mis. stok node penuh, nama server tidak valid",
                      confirmLabel: "Ya, tolak",
                      required: true,
                    });
                    if (reason)
                      void act(() => jpost(`/api/billing/orders/${o.id}`, { action: "reject", reason }), "Pesanan ditolak");
                  }}>Tolak</button>
                </div>
              </div>
            ))}
          </div>

          <div className="panel">
            <div className="ph2"><h2>Node default</h2><span className="s">dipakai saat pesanan disetujui tanpa pilih node</span></div>
            <div className="pad">
              <select
                aria-label="Node default"
                value={adm?.default_node_id ?? ""}
                disabled={busy}
                onChange={async (e) => {
                  const next = e.target.value ? Number(e.target.value) : null;
                  if (next === adm?.default_node_id) return;
                  const nm = (adm?.nodes ?? []).find((n) => n.id === next)?.name ?? "?";
                  const ok = await confirm({ title: `Jadikan ${nm} node default?`, detail: "Pesanan yang disetujui tanpa pilihan node akan dibuat di node ini.", confirmLabel: "Ya, jadikan default" });
                  if (ok) void act(() => jpost("/api/billing/admin", { op: "default_node", node_id: next }, "PATCH"), "Node default diperbarui");
                  else e.target.value = String(adm?.default_node_id ?? "");
                }}
              >
                {(adm?.nodes ?? []).map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name} — {n.fqdn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="panel">
            <div className="ph2"><h2>Harga paket</h2><span className="s">berlaku untuk pesanan berikutnya</span></div>
            <div className="node-form b-form">
              {(adm?.plans ?? []).map((p) => (
                <label key={p.id} className="field">
                  <span>{p.name} · {gb(p.ram_mb)} · {p.cpu_pct}%</span>
                  <input
                    type="number"
                    defaultValue={p.price_idr}
                    onBlur={async (e) => {
                      const v = Math.round(Number(e.target.value));
                      if (!(v > 0) || v === p.price_idr) return;
                      const ok = await confirm({ title: `Ubah harga ${p.name}?`, detail: `${rp(p.price_idr)} → ${rp(v)} per bulan, berlaku untuk pesanan berikutnya.`, confirmLabel: "Ya, simpan harga" });
                      if (ok) void act(() => jpost("/api/billing/admin", { op: "plan", id: p.id, plan: { price_idr: v } }, "PATCH"), `Harga ${p.name} → ${rp(v)}`);
                      else e.target.value = String(p.price_idr);
                    }}
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="panel">
            <div className="ph2"><h2>Saldo klien</h2><span className="s">tambah/kurangi manual (tercatat di ledger)</span></div>
            <div className="pad" style={{ paddingBottom: 0 }}>
              <div className="search" style={{ width: "100%" }}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="11" cy="11" r="6.2" />
                  <path d="M20 20l-4.2-4.2" />
                </svg>
                <input
                  value={userQ}
                  onChange={(e) => setUserQ(e.target.value)}
                  placeholder="Cari nama pengguna…"
                  aria-label="Cari klien"
                />
              </div>
            </div>
            {(adm?.users ?? [])
              .filter((u) => !userQ.trim() || `${u.username} ${u.name}`.toLowerCase().includes(userQ.trim().toLowerCase()))
              .map((u) => (
              <div key={u.id} className="row">
                <div><b>{u.username}</b> <span className="mut">{roleLabel(u.role)}</span><div className="mut">{rp(u.balance)}</div></div>
                <div className="btns">
                  <input
                    className="mono"
                    style={{ width: 110 }}
                    type="number"
                    placeholder="± Rp"
                    aria-label={`Penyesuaian saldo ${u.username}`}
                    value={adj[u.id] ?? ""}
                    onChange={(e) => setAdj((prev) => ({ ...prev, [u.id]: e.target.value }))}
                  />
                  <button className="btn ghost" disabled={busy} onClick={async () => {
                    const v = Math.round(Number(adj[u.id] ?? 0));
                    if (!v) return;
                    const ok = await confirm({
                      title: `${v > 0 ? "Tambah" : "Kurangi"} saldo ${u.username} ${rp(Math.abs(v))}?`,
                      detail: `Saldo ${rp(u.balance)} → ${rp(u.balance + v)}. Tercatat di ledger.`,
                      confirmLabel: "Ya, terapkan",
                      destructive: v < 0,
                    });
                    if (!ok) return;
                    await act(() => jpost("/api/billing/admin", { op: "adjust", user_id: u.id, amount: v, note: `admin:${v > 0 ? "kredit" : "debit"}` }, "PATCH"), `Saldo ${u.username} disesuaikan`);
                    setAdj((prev) => ({ ...prev, [u.id]: "" }));
                  }}>Terapkan</button>
                </div>
              </div>
            ))}
          </div>

          {(adm?.subscriptions.length ?? 0) > 0 && (
            <div className="panel">
              <div className="ph2"><h2>Semua langganan</h2><span className="s">{adm?.subscriptions.length} server</span></div>
              <div className="list">
                {(adm?.subscriptions ?? []).map((s) => (
                  <div key={s.server_uuid} className="row">
                    <div><Link href={`/servers/${s.server_uuid}`}>{s.server_name ?? `${s.server_uuid.slice(0, 8)}…`}</Link> · {nameOf(s.user_id ?? 0)} · {planName(s.plan_id)}
                      <div className="mut">{s.period_end ? `s/d ${tgl(s.period_end)}` : "belum ditagih"} · {rp(s.price_idr)}</div>
                    </div>
                    <span className={statusChip(s.status)}>{statusLabel(s.status)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
