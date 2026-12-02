import { site } from "@/lib/config";

export const metadata = {
  title: "Syarat layanan",
  description: "Ketentuan sewa server Minecraft: akun, larangan, masa aktif, data, dan pembatasan tanggung jawab.",
  alternates: { canonical: "/syarat/" },
};

export default function SyaratPage() {
  return (
    <section className="last">
      <div className="wrap prose">
        <p className="mono">Legal</p>
        <h1 style={{ fontSize: "clamp(28px,4vw,40px)", fontWeight: 400, margin: "8px 0 18px", letterSpacing: "-.02em", lineHeight: 1.1 }}>
          Syarat layanan
        </h1>

        <p>
          Ringkas dan tanpa jebakan: ini yang kamu setujui saat menyewa server di {site.brand}.
        </p>

        <h2>Akun dan akses</h2>
        <ul>
          <li>Server untuk Minecraft <b>Java Edition dan Bedrock</b>. <b>Online-mode bisa diubah</b>: mendukung akun resmi maupun non-premium (crack).</li>
          <li>Kamu bertanggung jawab menjaga kredensial panel. Jangan bagikan akun pemilik.</li>
          <li>Akses teman diberikan per server dengan peran terbatas; kamu bisa mencabutnya kapan saja.</li>
        </ul>

        <h2>Yang tidak boleh</h2>
        <ul>
          <li>Serangan jaringan, pemindaian port, atau aktivitas yang membebani jaringan rumah penyedia.</li>
          <li>Konten ilegal, perjudian, atau jual-beli akun Minecraft.</li>
          <li>Menambang kripto, mengirim spam, atau memakai server sebagai proksi/VPN.</li>
          <li>Upaya menembus isolasi antar server di mesin yang sama.</li>
        </ul>
        <p>
          Pelanggaran membuat layanan dihentikan tanpa pengembalian dana, dan data dapat dihapus
          tanpa pemberitahuan lebih dulu.
        </p>

        <h2>Masa aktif dan data</h2>
        <ul>
          <li>Masa aktif dihitung per bulan sejak server aktif, bukan sejak pembayaran.</li>
          <li>Pengingat dikirim tiga hari sebelum masa aktif berakhir.</li>
          <li>Setelah masa aktif berakhir, server dimatikan dan data disimpan <b>14 hari</b> sebelum dihapus permanen.</li>
          <li>Backup harian disimpan terbatas sesuai paket. Kamu bisa mengunduh arsip kapan pun selama masa aktif.</li>
        </ul>

        <h2>Kuota dan performa</h2>
        <ul>
          <li>RAM dan CPU dibatasi sesuai paket dan ditegakkan sistem; permintaan di atas kuota ditolak.</li>
          <li>TPS bergantung pada mod, jumlah pemain, dan dunia, bukan hanya kuota. Kami membantu mendiagnosis, bukan menjanjikan angka tertentu.</li>
        </ul>

        <h2>Pengembalian dana</h2>
        <p>
          Server yang belum aktif bisa dibatalkan dan dana dikembalikan penuh. Setelah server aktif,
          pengembalian dana hanya diberikan bila layanan tidak bisa dijalankan karena kesalahan kami.
        </p>

        <h2>Batasan tanggung jawab</h2>
        <p>
          Kami menjaga layanan agar berjalan, tetapi tidak menjamin bebas gangguan sepenuhnya.
          Simpan salinan dunia penting milikmu. Tanggung jawab kami dibatasi pada biaya layanan
          yang sudah dibayarkan.
        </p>

        <p className="hint">
          Pertanyaan soal ketentuan ini: hubungi kami lewat halaman kontak sebelum memesan.
        </p>
      </div>
    </section>
  );
}
