import Link from "next/link";
import { site, social, waLink } from "@/lib/config";

const cols = [
  {
    title: "Produk & Layanan",
    items: [
      ["Server Minecraft", "/paket/"],
      ["Cara order", "/cara-order/"],
    ],
  },
  {
    title: "Media Sosial",
    items: [
      ["WhatsApp", social.whatsapp],
      ["Discord", social.discord],
      ["TikTok", social.tiktok],
      ["Instagram", social.instagram],
    ],
  },
  {
    title: "Legalitas",
    items: [
      ["Syarat & Ketentuan", "/syarat/"],
      ["Kebijakan Privasi", "/syarat/"],
    ],
  },
  {
    title: "Support",
    items: [
      ["Panduan Pengguna", "/panduan/"],
      ["FAQ", "/faq/"],
    ],
  },
];

export default function Footer() {
  return (
    <footer>
      <div className="wrap">
        <div className="foot-grid">
          <div className="foot-brand">
            <Link className="brand" href="/">
              <img src="/brand/logo-192.png" alt="" width={44} height={44} />
              {site.brand}
            </Link>
            <p>{site.footerNote}</p>
          </div>

          {cols.map((c) => (
            <div key={c.title} className="foot-col">
              <h2>{c.title}</h2>
              <ul>
                {c.items.map(([label, href]) =>
                  !href ? (
                    <li key={label} className="soon">
                      {label}
                    </li>
                  ) : href.startsWith("http") ? (
                    <li key={label}>
                      <a href={href} target="_blank" rel="noopener">
                        {label}
                      </a>
                    </li>
                  ) : (
                    <li key={label}>
                      <Link href={href}>{label}</Link>
                    </li>
                  ),
                )}
              </ul>
            </div>
          ))}
        </div>

        <p className="note">
          © {new Date().getFullYear()} {site.brand}. Server Minecraft. Tidak berafiliasi dengan
          Mojang Studios atau Microsoft. Minecraft adalah merek dagang Mojang Studios. Layanan hanya
          untuk Java Edition dengan akun resmi (online-mode aktif) — sesuai EULA Minecraft.{" "}
          <a href={waLink("Halo, saya mau tanya paket server Minecraft.")} target="_blank" rel="noopener">
            Hubungi kami
          </a>
          .
        </p>
      </div>
    </footer>
  );
}
