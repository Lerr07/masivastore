import Plans from "@/components/Plans";

export const metadata = {
  title: "Paket & harga server Minecraft",
  description:
    "Paket server Minecraft: Wood 2 GB, Stone 3 GB, Iron 4 GB, Gold 6 GB. RAM, jatah CPU, disk, slot pemain, dan harga per bulan.",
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
              <p>Paket Wood 2 GB cukup. Beban terbesar bukan RAM, tapi chunk loading saat pemain menyebar.</p>
            </article>
            <article className="feat">
              <h3>Paper dengan beberapa plugin, 1–5 pemain</h3>
              <p>Stone 3 GB. Plugin ringan seperti EssentialsX dan CoreProtect menekan beban, tapi render distance tetap butuh ruang.</p>
            </article>
            <article className="feat">
              <h3>SMP komunitas, 1–10 pemain</h3>
              <p>Iron 4 GB ke atas. Plugin Paper, world border besar, dan backup lebih sering menuntut RAM dan CPU.</p>
            </article>
          </div>
        </div>
      </section>
    </>
  );
}
