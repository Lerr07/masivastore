import Link from "next/link";
import Plans from "@/components/Plans";
import Features from "@/components/Features";
import FaqList from "@/components/FaqList";
import { site, steps, waLink } from "@/lib/config";

export const metadata = {
  alternates: { canonical: "/" },
};

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="wrap hero-in">
          <div>
            <p className="mono">Server Minecraft Java dan Bedrock</p>
            <h1>
              Server Minecraft yang kamu <em>pegang sendiri</em>.
            </h1>
            <p className="lede wrap-p">
              Sewa server, live console, berkas, mod, backup, dan jadwal otomatis di
              panelmu. Untuk main bareng teman tanpa ribet.
            </p>
            <div className="cta">
              <Link className="btn primary" href="/cara-order/">Mulai dari paket Wood</Link>
              <Link className="btn ghost" href="/paket/">Bandingkan paket</Link>
              <small>Mulai Rp16.000/bln · server aktif hitungan menit setelah pembayaran.</small>
            </div>

            <ul className="hero-proof">
              <li><b>7</b> ukuran paket, 1–20 pemain</li>
              <li><b>1</b> panel untuk console, backup, mod</li>
              <li><b>0</b> biaya setup gratis</li>
            </ul>

            <div className="hero-term" aria-hidden="true">
              <div className="bar"><i />console · smp-kamu</div>
              <pre>
                <span className="d">[04:41:07]</span> Loading 11 mods{"\n"}
                <span className="d">[04:41:08]</span> fabric-api, lithium, c2me{"\n"}
                <span className="d">[04:41:09]</span> Preparing level world{"\n"}
                <span className="g">[04:41:14]</span> Done (4.812s)! type help{"\n"}
                <span className="d">[04:41:20]</span> Andi joined the game{"\n"}
                <span className="d">[04:41:22]</span> Budi joined the game
              </pre>
            </div>
          </div>
        </div>
      </section>

      <section id="paket">
        <div className="wrap">
          <div className="sec-head">
            <h2>Pilih ukuran servermu</h2>
            <p className="mono">Tujuh pilihan paket</p>
          </div>
          <Plans />
        </div>
      </section>

      <section>
        <div className="wrap">
          <div className="sec-head">
            <h2>Semua yang kamu butuh, tanpa panel tambahan</h2>
          </div>
          <Features />
        </div>
      </section>

      <section>
        <div className="wrap">
          <div className="sec-head">
            <h2>Tiga langkah</h2>
            <p className="mono">Cara order</p>
          </div>
          <div className="steps">
            {steps.map((s) => (
              <div key={s.n} className="step">
                <div className="n">{s.n}</div>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </div>
            ))}
          </div>
          <p className="hint">
            <Link href="/cara-order/">Isi formulir pesanan</Link>
            {waLink("Halo, saya mau tanya paket server Minecraft.") ? (
              <>
                {" "}
                atau{" "}
                <a href={waLink("Halo, saya mau tanya paket server Minecraft.")} target="_blank" rel="noopener">
                  tanya langsung lewat WhatsApp
                </a>
              </>
            ) : (
              <>
                {" "}
                atau <Link href="/kontak/">hubungi kami</Link>
              </>
            )}
            .
          </p>
        </div>
      </section>

      <section>
        <div className="wrap">
          <div className="sec-head">
            <h2>Pertanyaan yang sering muncul</h2>
            <p className="mono">FAQ</p>
          </div>
          <FaqList limit={3} />
          <p className="hint">
            <Link href="/faq/">Baca semua pertanyaan</Link>
          </p>
        </div>
      </section>

      <section className="last">
        <div className="wrap">
          <div className="sec-head">
            <h2>Siap buka server malam ini?</h2>
            <p className="mono">Mulai</p>
            <p>
              Pilih paket, kirim pesanan, lalu main. Kalau bingung menentukan ukuran, ceritakan
              jumlah pemain dan mod yang mau dipakai — kami sarankan yang paling pas.
            </p>
          </div>
          <div className="cta">
            <Link className="btn primary" href="/cara-order/">Pesan server</Link>
            <Link className="btn ghost" href="/panduan/">Cara menyambung</Link>
          </div>
        </div>
      </section>
    </>
  );
}
