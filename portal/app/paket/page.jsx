import Plans from "@/components/Plans";

export const metadata = {
  title: "Paket & harga server Minecraft",
  description:
    "Paket server Minecraft: Hemat 1 GB, Standar 2 GB, Plus 4 GB. RAM, jatah CPU, disk, alokasi port, dan rekomendasi jumlah pemain.",
  alternates: { canonical: "/paket/" },
};

export default function PaketPage() {
  return (
    <>
      <section>
        <div className="wrap">
          <div className="sec-head">
            <p className="mono">Paket</p>
            <h1 style={{ fontSize: "clamp(28px,4vw,42px)", fontWeight: 400, margin: "8px 0", letterSpacing: "-.02em", lineHeight: 1.1 }}>
              Paket &amp; kuota
            </h1>
          </div>
          <Plans />
        </div>
      </section>

      <section>
        <div className="wrap">
          <div className="sec-head">
            <h2>Cara memilih ukuran</h2>
          </div>
          <div className="grid-2">
            <article className="feat">
              <h3>Vanilla / survival santai, 1–3 pemain</h3>
              <p>Paket Hemat cukup. Beban terbesar bukan RAM, tapi chunk loading saat pemain menyebar.</p>
            </article>
            <article className="feat">
              <h3>Fabric + beberapa mod, 1–5 pemain</h3>
              <p>Standar. Mod seperti Lithium dan FerriteCore menekan RAM, tapi render distance tetap butuh ruang.</p>
            </article>
            <article className="feat">
              <h3>SMP komunitas, 1–10 pemain</h3>
              <p>Plus. Plugin Paper, world border besar, dan backup lebih sering menuntut RAM dan CPU.</p>
            </article>
          </div>
        </div>
      </section>
    </>
  );
}
