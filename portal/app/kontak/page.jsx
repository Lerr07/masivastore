import { site, social, waLink } from "@/lib/config";
import Link from "next/link";

export const metadata = {
  title: "Kontak",
  description:
    "Hubungi MasivaStore soal paket server Minecraft: pertanyaan sebelum pesan, gangguan server, atau permintaan data.",
  alternates: { canonical: "/kontak/" },
};

export default function KontakPage() {
  const wa = waLink(`Halo ${site.brand}, saya mau tanya soal server Minecraft.`);
  return (
    <section className="last">
      <div className="wrap prose">
        <p className="mono">Kontak</p>
        <h1 style={{ fontSize: "clamp(28px,4vw,40px)", fontWeight: 400, margin: "8px 0 18px", letterSpacing: "-.02em", lineHeight: 1.1 }}>
          Hubungi kami
        </h1>

        <p>
          Pertanyaan sebelum memesan, gangguan server, atau urusan data — semua lewat jalur yang sama.
          Sebutkan nama server atau nama akun panel supaya kami bisa langsung memeriksa.
        </p>

        <h2>Jalur tercepat</h2>
        <ul>
          {wa ? (
            <li>
              <b>WhatsApp:</b>{" "}
              <a href={wa} target="_blank" rel="noopener">
                chat admin
              </a>{" "}
              — jam 08.00–21.00 WIB, balasan biasanya dalam satu jam.
            </li>
          ) : null}
          <li>
            <b>Formulir pesanan:</b> <Link href="/cara-order/">halaman cara order</Link>, isinya
            langsung tersusun jadi pesan siap kirim.
          </li>
        </ul>

        <h2>Untuk gangguan server</h2>
        <ul>
          <li>Sertakan nama server dan waktu kejadian.</li>
          <li>Sebutkan apa yang berubah sebelum masalah muncul: plugin baru, mod, atau jumlah pemain.</li>
          <li>
            Tempelkan 20–30 baris terakhir dari konsol panel bila ada pesan galat — itu memotong
            waktu diagnosis paling banyak.
          </li>
        </ul>

        <h2>Panel klien</h2>
        <p>
          Kelola server sendiri kapan saja:{" "}
          <a href={site.panelUrl}>masuk ke panel</a>. Konsol, backup, berkas, dan akses teman ada di sana.
        </p>
      </div>
    </section>
  );
}
