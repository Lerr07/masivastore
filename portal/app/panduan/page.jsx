import Link from "next/link";
import { site } from "@/lib/config";

export const metadata = {
  title: "Panduan menyambung ke server Minecraft",
  description:
    "Cara masuk ke server Minecraft Java: pilih versi dan loader yang tepat, pasang Fabric API bila perlu, lalu tambahkan alamat server. Plus solusi kalau ditolak.",
  alternates: { canonical: "/panduan/" },
};

export default function PanduanPage() {
  return (
    <section className="last">
      <div className="wrap prose">
        <p className="mono">Panduan</p>
        <h1 style={{ fontSize: "clamp(28px,4vw,42px)", fontWeight: 400, margin: "8px 0 18px", letterSpacing: "-.02em", lineHeight: 1.1 }}>
          Cara menyambung ke server
        </h1>

        <p>
          Setelah pembayaran, kamu menerima dua hal: alamat server (mis. <code>nama.server:25565</code>)
          dan akun panel. Alamat itu yang dimasukkan ke Minecraft; panel dipakai dari browser.
        </p>

        <h2>1. Samakan versi dan loader</h2>
        <p>
          Server menolak klien dengan versi berbeda. Kalau server memakai <b>Paper</b>, cukup
          jalankan Minecraft versi yang sama tanpa mod. Kalau server memakai <b>Fabric</b>, pasang
          Fabric Loader versi yang sama dengan servernya.
        </p>

        <h2>2. Pasang mod sisi klien (kalau perlu)</h2>
        <p>
          Server Fabric biasanya hanya mewajibkan <b>Fabric API</b>. Mod seperti Sodium, Iris, atau
          Lithium adalah sisi klien: mempercepat dan mempercantik tampilanmu, tidak perlu dipasang
          di server.
        </p>
        <ul>
          <li>Unduh Fabric API untuk versi Minecraft yang dipakai server.</li>
          <li>Letakkan berkas <code>.jar</code> di folder <code>mods</code> milikmu.</li>
          <li>Jalankan profil Fabric di launcher.</li>
        </ul>

        <h2>3. Tambahkan alamat server</h2>
        <ul>
          <li>Multiplayer → Add Server.</li>
          <li>Tempel alamat dari panel, mis. <code>nama.server:25565</code>.</li>
          <li>Join. Login memakai akun Minecraft. Pengaturan online-mode bisa diubah di panel.</li>
        </ul>

        <h2>Kalau ditolak atau putus</h2>
        <ul>
          <li>
            <b>“Incompatible client”</b>, versi Minecraft atau Fabric Loader tidak sama dengan
            server. Cek di panel → halaman Resource.
          </li>
          <li>
            <b>“Outdated client/server”</b>, biasanya mod yang belum cocok, bukan alamat salah.
          </li>
          <li>
            <b>Server terasa berat</b>, lihat TPS di panel. Di bawah 19 berarti server kekurangan
            CPU; naikkan jatah CPU lewat menu Resource.
          </li>
          <li>
            <b>Tidak bisa masuk sama sekali</b>, buka panel → Console, lihat 20 baris terakhir
            sebelum server mati, lalu kirim ke kami lewat halaman Kontak.
          </li>
        </ul>

        <p className="hint">
          Masih mentok? <Link href="/cara-order/">Hubungi kami</Link> dengan potongan log terakhir,
          kami bantu baca, bukan menebak.
        </p>

        <p className="hint">Panduan ini ditulis untuk {site.brand}, server Java Edition.</p>
      </div>
    </section>
  );
}
