import Link from "next/link";

export const metadata = {
  title: "Halaman tidak ditemukan",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <section className="last">
      <div className="wrap" style={{ padding: "80px 0" }}>
        <p className="mono">404</p>
        <h1 style={{ fontSize: "clamp(28px,4vw,40px)", fontWeight: 400, margin: "8px 0 14px", letterSpacing: "-.02em" }}>
          Halaman ini tidak ada
        </h1>
        <p style={{ color: "var(--ink-2)", margin: "0 0 22px" }}>
          Mungkin alamatnya salah ketik, atau halaman sudah dipindah.
        </p>
        <div className="cta">
          <Link className="btn primary" href="/">Kembali ke beranda</Link>
          <Link className="btn ghost" href="/paket/">Lihat paket</Link>
        </div>
      </div>
    </section>
  );
}
