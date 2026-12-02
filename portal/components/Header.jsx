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
          <img src="/brand/logo-560.png" alt="MasivaStore" width={40} height={40} />
          {site.brand}
        </Link>
        <details className="nav-menu">
          <summary aria-label="Buka menu">
            <span className="nav-bars" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </summary>
          <nav aria-label="Navigasi utama">
            {links.map(([href, label]) => (
              <Link key={href} href={href}>
                {label}
              </Link>
            ))}
          </nav>
        </details>
        <nav className="nav-desk" aria-label="Navigasi utama">
          {links.map(([href, label]) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </nav>
        <a className="btn ghost nav-login" href={site.panelUrl}>
          Masuk panel
        </a>
        {waLink("Halo, saya mau sewa server Minecraft.") ? (
          <a className="btn primary nav-wa" href={waLink("Halo, saya mau sewa server Minecraft.")} target="_blank" rel="noopener">
            Sewa sekarang
          </a>
        ) : (
          <Link className="btn primary nav-wa" href="/cara-order/">
            Sewa sekarang
          </Link>
        )}
      </div>
    </header>
  );
}
