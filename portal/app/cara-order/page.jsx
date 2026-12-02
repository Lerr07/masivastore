import OrderForm from "@/components/OrderForm";
import Link from "next/link";
import { site, steps, waLink } from "@/lib/config";

export const metadata = {
  title: "Cara order server Minecraft",
  description:
    "Alur pemesanan server Minecraft: pilih paket, kirim data server lewat WhatsApp, bayar, lalu terima akses panel dan alamat server.",
  alternates: { canonical: "/cara-order/" },
};

export default function OrderPage() {
  return (
    <section className="last">
      <div className="wrap">
        <div className="sec-head">
          <p className="mono">Order</p>
          <h1 style={{ fontSize: "clamp(28px,4vw,42px)", fontWeight: 400, margin: "8px 0", letterSpacing: "-.02em", lineHeight: 1.1 }}>
            Pesan server
          </h1>
          <p>
            Formulir ini menyusun ringkasan pesanan (paket, jenis server, versi) yang bisa langsung
            kamu kirim lewat WhatsApp atau tempel di halaman Kontak. Tidak ada data yang dikirim ke
            server kami selain yang terlihat di pesan itu.
          </p>
        </div>

        <div className="steps" style={{ marginBottom: 28 }}>
          {steps.map((s) => (
            <div key={s.n} className="step">
              <div className="n">{s.n}</div>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </div>
          ))}
        </div>

        <div className="order">
          <OrderForm />
          <aside className="pay">
            <h2>Pembayaran</h2>
            <ol>
              <li>Pilih paket, kirim pesanan.</li>
              <li>Kami balas total biaya dan nomor rekening.</li>
              <li>Bayar, kirim bukti transfer.</li>
              <li>Akses panel dan alamat server dikirim ke chat yang sama.</li>
            </ol>
            <p className="hint">
              Perpanjangan manual: kami ingatkan tiga hari sebelum masa aktif habis. Data server
              disimpan <b>14 hari</b> setelah masa aktif berakhir sebelum dihapus.
            </p>
            <p className="hint">
              Belum yakin paketnya?{" "}
              {waLink(`Halo ${site.brand}, saya mau konsultasi paket server Minecraft.`) ? (
                <a href={waLink(`Halo ${site.brand}, saya mau konsultasi paket server Minecraft.`)} target="_blank" rel="noopener">
                  Tanya dulu
                </a>
              ) : (
                <Link href="/kontak/">Hubungi kami</Link>
              )}
              {" "}kami sarankan yang paling pas, bukan yang paling mahal.
            </p>
          </aside>
        </div>
      </div>
    </section>
  );
}
