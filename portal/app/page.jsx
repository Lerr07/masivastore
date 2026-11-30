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
            <p className="mono">Server Minecraft Java · Fabric &amp; Paper</p>
            <h1>
              Server Minecraft yang <em>kamu pegang sendiri</em>.
            </h1>
            <p>
              Bukan sekadar disewakan: console, berkas, mod, backup, dan jadwal otomatis ada di
              panelmu. Untuk pemain yang ingin main bareng teman tanpa jadi admin server penuh waktu.
            </p>
            <div className="cta">
              <Link className="btn primary" href="/cara-order/">Mulai dari paket Hemat</Link>
              <Link className="btn ghost" href="/paket/">Bandingkan paket</Link>
              <small>Server aktif dalam hitungan menit setelah pembayaran.</small>
            </div>
          </div>

          <div className="hero-term" aria-hidden="true">
            <div className="bar">
              <i />
              panel — console smp-kamu
            </div>
            <pre>
              <span className="d">[04:41:07]</span> Loading 11 mods: fabric-api, lithium, c2me-fabric +8{"\n"}
              <span className="d">[04:41:09]</span> Preparing level &quot;world&quot;{"\n"}
              <span className="g">[04:41:14]</span> Done (4.812s)! For help, type &quot;help&quot;{"\n"}
              <span className="d">[04:41:20]</span> Andi joined the game{"\n"}
              <span className="d">[04:41:22]</span> Budi joined the game
            </pre>
          </div>
        </div>
      </section>

      <section id="paket">
        <div className="wrap">
          <div className="sec-head">
            <p className="mono">Paket</p>
            <h2>Tiga ukuran, satu panel yang sama</h2>
            <p>
              Kuota benar-benar ditegakkan sistem, bukan sekadar tulisan di brosur: RAM tiap server
              dikunci di level layanan, dan jatah CPU ditulis dalam persen seperti panel game pada
              umumnya — 100% berarti satu core penuh.
            </p>
          </div>
          <Plans />
        </div>
      </section>

      <section>
        <div className="wrap">
          <div className="sec-head">
            <p className="mono">Fitur</p>
            <h2>Yang biasanya baru ada di panel mahal</h2>
          </div>
          <Features />
        </div>
      </section>

      <section>
        <div className="wrap">
          <div className="sec-head">
            <p className="mono">Cara order</p>
            <h2>Tiga langkah, tanpa akun yang ruwet</h2>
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
            <Link href="/cara-order/">Isi formulir pesanan</Link> atau{" "}
            <a href={waLink(`Halo ${site.brand}, saya mau tanya paket server Minecraft.`)} target="_blank" rel="noopener">
              tanya langsung lewat WhatsApp
            </a>.
          </p>
        </div>
      </section>

      <section>
        <div className="wrap">
          <div className="sec-head">
            <p className="mono">FAQ</p>
            <h2>Pertanyaan yang sering muncul</h2>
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
            <p className="mono">Mulai</p>
            <h2>Siap buka server malam ini?</h2>
            <p>
              Pilih paket, kirim pesanan, dan main. Kalau bingung menentukan ukuran, ceritakan
              jumlah pemain dan mod yang mau dipakai — kami sarankan yang paling pas, bukan yang
              paling mahal.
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
