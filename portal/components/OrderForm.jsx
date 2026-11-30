"use client";

import { useEffect, useMemo, useState } from "react";
import { plans, site, waLink } from "@/lib/config";

/* Satu-satunya komponen interaktif: menyusun pesan WhatsApp dari isian.
   Tidak ada data yang dikirim ke server — portal ini statis. */
/* Pilihan jenis server di portal. Urutan: yang paling sering dipesan dulu. */
const LOADERS = [
  { id: "paper", name: "Paper (plugin)" },
  { id: "purpur", name: "Purpur (plugin)" },
  { id: "fabric", name: "Fabric (mod)" },
  { id: "vanilla", name: "Vanilla" },
];

export default function OrderForm({ initialPlan = "" }) {
  const [form, setForm] = useState({
    nama: "",
    server: "",
    paket: initialPlan || plans[0].id,
    loader: "paper",
    versi: "",
    catatan: "",
  });
  const [versiList, setVersiList] = useState([]);
  const [versiNote, setVersiNote] = useState("memuat daftar versi…");
  const [hint, setHint] = useState("Pesan akan dibuka di WhatsApp. Periksa dulu isinya sebelum dikirim.");

  const waConfigured = useMemo(() => /^62\d{8,14}$/.test(site.wa), []);

  // Ekspor statis tidak bisa membaca query di server, jadi ?paket= dibaca di klien.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("paket");
    if (id && plans.some((p) => p.id === id)) setForm((s) => ({ ...s, paket: id }));
  }, []);

  // Daftar versi diambil dari /api/versions (server portal, cache 10 menit) supaya
  // pengunjung memilih versi yang benar-benar ada, bukan mengetik tebakan.
  useEffect(() => {
    let alive = true;
    setVersiNote("memuat daftar versi…");
    fetch(`/api/versions/?software=${encodeURIComponent(form.loader)}`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        const list = j.versions || [];
        setVersiList(list);
        setVersiNote(list.length ? "" : j.error ? `gagal memuat versi: ${j.error}` : "tidak ada versi");
        setForm((s) => ({ ...s, versi: list.includes(s.versi) ? s.versi : list[0] || "" }));
      })
      .catch((e) => {
        if (!alive) return;
        setVersiList([]);
        setVersiNote(`gagal memuat versi: ${e.message || e}`);
      });
    return () => {
      alive = false;
    };
  }, [form.loader]);

  const set = (k) => (e) => setForm((s) => ({ ...s, [k]: e.target.value }));

  const submit = (e) => {
    e.preventDefault();
    const plan = plans.find((p) => p.id === form.paket);
    const lines = [
      `Halo ${site.brand}, saya mau sewa server Minecraft.`,
      "",
      `Nama: ${form.nama}`,
      `Nama server: ${form.server}`,
      `Paket: ${plan ? plan.name : form.paket}`,
      `Versi: ${form.versi} ${LOADERS.find((l) => l.id === form.loader)?.name ?? form.loader}`,
    ];
    if (form.catatan.trim()) lines.push(`Catatan: ${form.catatan.trim()}`);
    window.open(waLink(lines.join("\n")), "_blank", "noopener");
    setHint(
      waConfigured
        ? "Pesan dibuka di WhatsApp. Kalau tidak terbuka, izinkan pop-up untuk situs ini."
        : "Nomor WhatsApp belum diatur di portal ini — pesanan belum bisa dikirim.",
    );
  };

  return (
    <form className="form-card" onSubmit={submit} autoComplete="off">
      <div className="field">
        <label htmlFor="fNama">Nama kamu</label>
        <input id="fNama" required maxLength={40} placeholder="mis. Farrel" value={form.nama} onChange={set("nama")} />
      </div>
      <div className="field">
        <label htmlFor="fServer">Nama server</label>
        <input id="fServer" required maxLength={32} placeholder="mis. Purbalingga SMP" value={form.server} onChange={set("server")} />
      </div>
      <div className="field">
        <label htmlFor="fPaket">Paket</label>
        <select id="fPaket" value={form.paket} onChange={set("paket")}>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} — {p.ram}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="fLoader">Jenis server</label>
        <select id="fLoader" value={form.loader} onChange={set("loader")}>
          {LOADERS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="fVersi">Versi Minecraft</label>
        <select id="fVersi" value={form.versi} onChange={set("versi")} required disabled={versiList.length === 0}>
          {versiList.length === 0 ? <option value="">{versiNote || "tidak ada versi"}</option> : null}
          {versiList.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        {versiList.length > 0 ? (
          <span className="hint" style={{ fontSize: 12 }}>
            {versiList.length} versi tersedia untuk {LOADERS.find((l) => l.id === form.loader)?.name}
          </span>
        ) : null}
      </div>
      <div className="field">
        <label htmlFor="fCatatan">Catatan (opsional)</label>
        <textarea id="fCatatan" maxLength={400} placeholder="mis. mau pakai mod Fabric, seed tertentu, atau jam backup" value={form.catatan} onChange={set("catatan")} />
      </div>
      <button className="btn primary" type="submit" style={{ width: "100%" }}>
        Kirim lewat WhatsApp
      </button>
      <p className="hint" aria-live="polite">{hint}</p>
    </form>
  );
}
