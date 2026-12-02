import FaqList from "@/components/FaqList";
import { faqs, site } from "@/lib/config";

export const metadata = {
  title: "Pertanyaan umum sewa server Minecraft",
  description:
    "Jawaban soal pemasangan mod Fabric dan plugin Paper, ganti versi Minecraft, pemulihan backup, dan upgrade paket.",
  alternates: { canonical: "/faq/" },
};

const faqLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

export default function FaqPage() {
  return (
    <section className="last">
      <div className="wrap">
        <div className="sec-head">
          <p className="mono">FAQ</p>
          <h1 style={{ fontSize: "clamp(28px,4vw,42px)", fontWeight: 400, margin: "8px 0", letterSpacing: "-.02em", lineHeight: 1.1 }}>
            Pertanyaan yang sering muncul
          </h1>
          <p>
            Kalau jawabannya belum ada di sini, tanyakan langsung. {site.brand} menjawab lewat
            jalur kontak yang tertera, bukan tiket yang menganggur berhari-hari.
          </p>
        </div>
        <FaqList openFirst={false} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }}
        />
      </div>
    </section>
  );
}
