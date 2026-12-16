"use client";

// Billing: satu halaman untuk klien (saldo, sewa, perpanjang) dan admin
// (setujui top-up/pesanan, atur harga paket, sesuaikan saldo).

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Plan = { id: string; name: string; ram_mb: number; cpu_pct: number; storage_gb: number; slots: number; price_idr: number; best: string; active: number };
type Sub = { server_uuid: string; server_name?: string; user_id?: number; plan_id: string | null; price_idr: number; period_end: string | null; status: string; grace_end: string | null };
type Topup = { id: number; user_id: number; username?: string; amount: number; status: string; created_at: string };
type Order = { id: number; user_id: number; username?: string; plan: string; server_name: string; loader: string; mc_version: string; status: string; error: string | null; created_at: string };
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

const rp = (n: number) => "Rp " + Math.round(n).toLocaleString("id-ID");
const tgl = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
const statusChip = (s: string) =>
  s === "active" ? "chip ok" : s === "grace" ? "chip p" : s === "suspended" ? "chip bad" : "chip";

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

  // form klien
  const [amount, setAmount] = useState("20000");
  const [note, setNote] = useState("");
  const [plan, setPlan] = useState("");
  const [srvName, setSrvName] = useState("");
  const [loader, setLoader] = useState("paper");
  const [mcver, setMcver] = useState("");
  const [versions, setVersions] = useState<string[]>([]);
  const [tab, setTab] = useState<"langganan" | "saldo" | "mutasi" | "riwayat">("langganan");
  // Node tujuan per pesanan (admin memilih sebelum menyetujui). Kosong = node default.
  const [orderNode, setOrderNode] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/billing", { cache: "no-store" });
      const j = (await r.json()) as Me & { error?: string };
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      setMe(j);
      if (!plan && j.plans[0]) setPlan(j.plans[0].id);
      if (j.role === "owner") {
        const a = await fetch("/api/billing/admin", { cache: "no-store" });
        if (a.ok) setAdm((await a.json()) as Admin);
      }
      setErr(null);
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

  if (err && !me) return <div className="banner bad">{err}</div>;
  if (!me) return <p className="mut">Memuat…</p>;

  const isAdmin = me.role === "owner";
  const pendingTopups = (adm?.topups ?? []).filter((t) => t.status === "pending");
  const pendingOrders = (adm?.orders ?? []).filter((o) => o.status === "pending");
  const nameOf = (uid: number) => adm?.users.find((u) => u.id === uid)?.username ?? `#${uid}`;
  // Label node untuk pesan hasil: pilihan eksplisit, atau nama node default.
  const nodeLabel = (v?: string) => {
    const nodes = adm?.nodes ?? [];
    const id = v ? Number(v) : adm?.default_node_id;
    return nodes.find((n) => n.id === id)?.name ?? `node ${id ?? "?"}`;
  };

  return (
    <div>
      <div className="ph">
        <div>
          <h1>Billing</h1>
        </div>
        <div className="act">
          <span className="chip">Saldo <b className="b-amt">{rp(me.balance)}</b></span>
        </div>
      </div>
      {err && <div className="banner bad">{err}</div>}
      {msg && <div className="banner ok">{msg}</div>}

      <div className="tabs" role="tablist" style={{ marginBottom: 12 }}>
        {([
          ["langganan", "Langganan"],
          ["saldo", "Isi saldo"],
          ["mutasi", "Mutasi saldo"],
          ["riwayat", "Riwayat pesanan"],
        ] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>

      {isAdmin && (
        <>
          <div className="panel">
            <div className="ph2"><h2>Menunggu persetujuan</h2>
              <span className="mut">{pendingTopups.length} top-up · {pendingOrders.length} pesanan</span>
            </div>
            {pendingTopups.length === 0 && pendingOrders.length === 0 && <div className="pad mut">Tidak ada yang menunggu.</div>}
            {pendingTopups.map((t) => (
              <div key={`t${t.id}`} className="row">
                <div>
                  <b>Top-up {rp(t.amount)}</b> · {t.username ?? `#${t.user_id}`}
                  <div className="mut">{tgl(t.created_at)}</div>
                </div>
                <div className="btns">
                  <button className="btn p" disabled={busy} onClick={() => act(() => jpost(`/api/billing/topups/${t.id}`, { action: "approve" }), `Top-up ${rp(t.amount)} disetujui`)}>Setujui</button>
                  <button className="btn ghost" disabled={busy} onClick={() => act(() => jpost(`/api/billing/topups/${t.id}`, { action: "reject" }), "Top-up ditolak")}>Tolak</button>
                </div>
              </div>
            ))}
            {pendingOrders.map((o) => (
              <div key={`o${o.id}`} className="row">
                <div>
                  <b>{o.server_name}</b> · paket {o.plan} · {o.loader} {o.mc_version}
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
                    onClick={() =>
                      act(
                        () =>
                          jpost(`/api/billing/orders/${o.id}`, {
                            action: "approve",
                            node_id: orderNode[o.id] ? Number(orderNode[o.id]) : null,
                          }),
                        `Server ${o.server_name} dibuat di ${nodeLabel(orderNode[o.id])}`,
                      )
                    }
                  >
                    Setujui &amp; buat
                  </button>
                  <button className="btn ghost" disabled={busy} onClick={() => act(() => jpost(`/api/billing/orders/${o.id}`, { action: "reject" }), "Pesanan ditolak")}>Tolak</button>
                </div>
              </div>
            ))}
          </div>

        </>
      )}

      <div className="panel" hidden={tab !== "langganan"}>
        <div className="ph2"><h2>Langganan saya</h2><span className="s">masa aktif 30 hari</span></div>
        {me.subscriptions.length === 0 && <div className="pad mut">Belum ada langganan. Pesan paket di bawah.</div>}
        {me.subscriptions.map((s) => (
          <div key={s.server_uuid} className="row">
            <div>
              <Link href={`/servers/${s.server_uuid}`}>{s.server_name ?? `${s.server_uuid.slice(0, 8)}…`}</Link>
              {s.plan_id ? ` · paket ${s.plan_id}` : ""}
              <div className="mut">
                {s.period_end ? `s/d ${tgl(s.period_end)} · ` : ""}{s.price_idr ? `${rp(s.price_idr)}/bulan` : "belum ditagih"}
                {s.status === "grace" && s.grace_end ? ` · grace s/d ${tgl(s.grace_end)}` : ""}
              </div>
            </div>
            <div className="btns">
              <span className={statusChip(s.status)}>{s.status}</span>
              <button className="btn p" disabled={busy} onClick={() => act(() => jpost("/api/billing/renew", { uuid: s.server_uuid }), "Langganan diperpanjang 30 hari")}>Perpanjang</button>
            </div>
          </div>
        ))}
      </div>

      <div className="panel" hidden={tab !== "langganan"}>
        <div className="ph2"><h2>Sewa server baru</h2></div>
        <div className="mod-grid">
          {me.plans.map((p) => (
            <div key={p.id} className={`mod-card${plan === p.id ? " on" : ""}`} onClick={() => setPlan(p.id)}>
              <div className="mod-ic">▣</div>
              <div>
                <div><b>{p.name}</b></div>
                <div className="mod-desc">{p.ram_mb} MB RAM · {p.cpu_pct}% CPU · {p.storage_gb} GB · {p.slots} slot</div>
                <div className="mut">{p.best}</div>
              </div>
              <div><b>{rp(p.price_idr)}</b><span className="mut">/bln</span></div>
            </div>
          ))}
        </div>
        <div className="node-form">
          <label className="field"><span>Nama server</span>
            <input value={srvName} onChange={(e) => setSrvName(e.target.value)} placeholder="nama servermu" maxLength={40} />
          </label>
          <label className="field"><span>Jenis</span>
            <select value={loader} onChange={(e) => setLoader(e.target.value)}>
              <option value="paper">Paper (Java)</option>
              <option value="vanilla">Vanilla (Java)</option>
              <option value="fabric">Fabric (Java, mod)</option>
              <option value="purpur">Purpur (Java)</option>
              <option value="forge">Forge (Java)</option>
              <option value="bedrock">Bedrock</option>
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
          <div className="btns">
            <button className="btn p" disabled={busy || !plan || srvName.trim().length < 3}
              onClick={() => act(() => jpost("/api/billing/orders", { plan, name: srvName, loader, mc_version: mcver }), "Pesanan dikirim — menunggu persetujuan admin").then(() => setSrvName(""))}>
              Pesan paket
            </button>
            <span className="mut">saldo {rp(me.balance)} · paket {plan}</span>
          </div>
        </div>
      </div>

      <div className="panel" hidden={tab !== "saldo"}>
        <div className="ph2"><h2>Isi saldo</h2><span className="s">transfer manual, lalu admin menyetujui</span></div>
        <div className="node-form">
          <label className="field"><span>Nominal (Rp)</span>
            <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} min={1000} step={1000} />
          </label>
          <label className="field"><span>Catatan (opsional)</span>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="transfer BCA a.n. ..." />
          </label>
          <div className="btns">
            <button className="btn p" disabled={busy || Number(amount) < 1000}
              onClick={() => act(() => jpost("/api/billing/topups", { amount: Number(amount), note }), "Permintaan top-up dikirim").then(() => setNote(""))}>
              Ajukan top-up
            </button>
          </div>
        </div>
        {me.topups.length > 0 && (
          <div className="list">
            {me.topups.map((t) => (
              <div key={t.id} className="row">
                <div>{rp(t.amount)}<div className="mut">{tgl(t.created_at)}</div></div>
                <span className={statusChip(t.status === "approved" ? "active" : t.status === "rejected" ? "suspended" : "")}>{t.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="panel" hidden={tab !== "mutasi"}>
        <div className="ph2"><h2>Mutasi saldo</h2><span className="s">50 terakhir</span></div>
        {me.ledger.length === 0 && <div className="pad mut">Belum ada mutasi.</div>}
        <div className="list">
          {me.ledger.map((l, i) => (
            <div key={i} className="row">
              <div><b className={l.delta >= 0 ? "ok" : ""}>{l.delta >= 0 ? "+" : ""}{rp(l.delta)}</b> <span className="mut">{l.ref ?? ""}</span><div className="mut">{tgl(l.created_at)}</div></div>
              <span className="mut">sisa {rp(l.balance_after)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="panel" hidden={tab !== "riwayat"}>
        <div className="ph2"><h2>Riwayat pesanan</h2></div>
        {me.orders.length === 0 ? <div className="pad mut">Belum ada pesanan.</div> : null}
        <div className="list">
          {me.orders.map((o) => (
            <div key={o.id} className="row">
              <div><b>{o.server_name}</b> <span className="mut">{o.plan} · {o.loader} {o.mc_version}</span>
                <div className="mut">{tgl(o.created_at)}{o.error ? ` · ${o.error}` : ""}</div>
              </div>
              <span className={statusChip(o.status === "active" ? "active" : o.status === "pending" ? "" : "suspended")}>{o.status}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Panel admin ops: harga & saldo klien. Di bawah panel yang klien butuhkan,
          dan tetap di dalam gate isAdmin — kalau tidak, klien melihat harga modal. */}
      {isAdmin && (
        <>
          <div className="panel">
            <div className="ph2"><h2>Node default</h2><span className="s">dipakai saat pesanan disetujui tanpa pilih node</span></div>
            <div className="pad">
              <select
                aria-label="Node default"
                value={adm?.default_node_id ?? ""}
                disabled={busy}
                onChange={(e) => act(() => jpost("/api/billing/admin", { op: "default_node", node_id: e.target.value ? Number(e.target.value) : null }, "PATCH"), "Node default diperbarui")}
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
            <div className="node-form">
              {(adm?.plans ?? []).map((p) => (
                <label key={p.id} className="field">
                  <span>{p.name} · {p.ram_mb} MB · {p.cpu_pct}%</span>
                  <input
                    type="number"
                    defaultValue={p.price_idr}
                    onBlur={(e) => {
                      const v = Math.round(Number(e.target.value));
                      if (v > 0 && v !== p.price_idr) void act(() => jpost("/api/billing/admin", { op: "plan", id: p.id, plan: { price_idr: v } }, "PATCH"), `Harga ${p.name} → ${rp(v)}`);
                    }}
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="panel">
            <div className="ph2"><h2>Saldo klien</h2><span className="s">tambah/kurangi manual (tercatat di ledger)</span></div>
            {(adm?.users ?? []).map((u) => (
              <div key={u.id} className="row">
                <div><b>{u.username}</b> <span className="mut">{u.role}</span><div className="mut">{rp(u.balance)}</div></div>
                <div className="btns">
                  <input className="mono" style={{ width: 110 }} type="number" placeholder="± Rp" id={`adj-${u.id}`} />
                  <button className="btn ghost" disabled={busy} onClick={() => {
                    const el = document.getElementById(`adj-${u.id}`) as HTMLInputElement | null;
                    const v = Math.round(Number(el?.value ?? 0));
                    if (!v) return;
                    void act(() => jpost("/api/billing/admin", { op: "adjust", user_id: u.id, amount: v, note: `admin:${v > 0 ? "kredit" : "debit"}` }, "PATCH"), `Saldo ${u.username} disesuaikan`);
                    if (el) el.value = "";
                  }}>Terapkan</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {isAdmin && (adm?.subscriptions.length ?? 0) > 0 && (
        <div className="panel">
          <div className="ph2"><h2>Semua langganan</h2><span className="s">{adm?.subscriptions.length} server</span></div>
          <div className="list">
            {(adm?.subscriptions ?? []).map((s) => (
              <div key={s.server_uuid} className="row">
                <div><Link href={`/servers/${s.server_uuid}`}>{s.server_name ?? `${s.server_uuid.slice(0, 8)}…`}</Link> · {nameOf(s.user_id ?? 0)} · {s.plan_id ?? "—"}
                  <div className="mut">{s.period_end ? `s/d ${tgl(s.period_end)}` : "belum ditagih"} · {rp(s.price_idr)}</div>
                </div>
                <span className={statusChip(s.status)}>{s.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
