import { site, waLink } from "@/lib/config";
import Link from "next/link";

export const metadata = {
  title: "Kebijakan privasi",
  description:
    "Data apa yang dikumpulkan MasivaStore saat kamu memesan server Minecraft, kenapa dikumpulkan, berapa lama disimpan, dan cara meminta penghapusan.",
  alternates: { canonical: "/privasi/" },
};

export default function PrivasiPage() {
  return (
    <section className="last">
      <div className="wrap prose">
        <p className="mono">Legal</p>
        <h1 style={{ fontSize: "clamp(28px,4vw,40px)", fontWeight: 400, margin: "8px 0 18px", letterSpacing: "-.02em", lineHeight: 1.1 }}>
          Kebijakan privasi
        </h1>

        <p>
          Kami hanya menyimpan data yang benar-benar dibutuhkan untuk menjalankan server dan menagih
          layanan. Tidak ada pelacakan iklan di {site.brand}.
        </p>

        <h2>Data yang kami kumpulkan</h2>
        <ul>
          <li><b>Saat memesan:</b> nama, nama server, paket, jenis dan versi server, serta kontak balasan bila kamu mengisinya.</li>
          <li><b>Akun panel:</b> nama pengguna, kata sandi tersimpan sebagai hash, dan peran (pemilik atau anggota).</li>
          <li><b>Operasional server:</b> log konsol, status proses, penggunaan RAM/CPU, dan arsip backup dunia.</li>
          <li><b>Data teknis:</b> alamat IP yang terlihat oleh server web saat kamu membuka situs atau panel.</li>
        </ul>

        <h2>Kenapa dikumpulkan</h2>
        <ul>
          <li>Membuat dan menjalankan server yang kamu sewa.</li>
          <li>Mendiagnosis gangguan yang kamu laporkan.</li>
          <li>Menegakkan kuota paket dan mencegah penyalahgunaan antar server.</li>
          <li>Menagih dan mengingatkan masa aktif.</li>
        </ul>

        <h2>Yang tidak kami lakukan</h2>
        <ul>
          <li>Data pemesan tidak dijual atau dibagikan ke pihak ketiga untuk pemasaran.</li>
          <li>Kami tidak membaca isi dunia atau isi chat pemain kecuali kamu meminta bantuan diagnosis.</li>
          <li>Tidak ada cookie iklan; cookie yang dipakai panel hanya untuk sesi login.</li>
        </ul>

        <h2>Berapa lama disimpan</h2>
        <ul>
          <li>Data pesanan dan akun: selama layanan aktif.</li>
          <li>Data server dan backup: <b>14 hari</b> setelah masa aktif berakhir, lalu dihapus permanen.</li>
          <li>Log konsol: bergilir otomatis, tidak disimpan tanpa batas.</li>
        </ul>

        <h2>Permintaanmu</h2>
        <p>
          Kamu bisa meminta salinan, koreksi, atau penghapusan data dengan menghubungi kami.
          Penghapusan akun juga menghapus server dan backup yang terkait, jadi lakukan setelah
          kamu yakin tidak membutuhkannya lagi.
        </p>
        <p className="hint">
          Kontak:{" "}
          {waLink("Halo, saya mau mengajukan permintaan terkait data pribadi saya.") ? (
            <a href={waLink("Halo, saya mau mengajukan permintaan terkait data pribadi saya.")} target="_blank" rel="noopener">
              WhatsApp admin
            </a>
          ) : (
            <Link href="/kontak/">halaman kontak</Link>
          )}
          .
        </p>
      </div>
    </section>
  );
}
