import Link from "next/link";
import { site, waLink } from "@/lib/config";

const links = [
  ["/paket/", "Paket"],
  ["/faq/", "FAQ"],
  ["/panduan/", "Panduan"],
  ["/cara-order/", "Cara order"],
];

export default function Header() {
  return (
    <header>
      <div className="wrap nav">
        <Link className="brand" href="/">
          <span className="mark" aria-hidden="true">MS</span>
          {site.brand}
        </Link>
        <nav aria-label="Navigasi utama">
          {links.map(([href, label]) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </nav>
        <a className="btn ghost nav-login" href={site.panelUrl}>
          Masuk panel
        </a>
        <a className="btn primary" href={waLink("Halo, saya mau sewa server Minecraft.")} target="_blank" rel="noopener">
          Sewa sekarang
        </a>
      </div>
    </header>
  );
}
