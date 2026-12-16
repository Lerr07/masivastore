"use client";

// Navigasi memakai URL sebagai state (usePathname).
// /wings dihapus: isinya duplikat /servers (tanpa pilihan pemilik, tanpa tombol primer).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";
import { ThemeToggle } from "./ThemeToggle";

const NAV = [
  { href: "/", label: "Dashboard", icon: "dash" },
  { href: "/servers", label: "Servers", icon: "servers" },
  { href: "/mods", label: "Mods / Plugins", icon: "mods" },
  { href: "/billing", label: "Billing", icon: "wallet" },
  { href: "/eggs", label: "Eggs", icon: "mods", adminOnly: true },
  { href: "/node", label: "Node", icon: "agent", adminOnly: true },
  { href: "/users", label: "Users", icon: "user", adminOnly: true },
  { href: "/account", label: "Akun saya", icon: "user" },
] as const;
// `me` diisi layout dari sesi login; tanpa auth (MC_AUTH bukan 1) tetap seperti dulu.
export function Sidebar({ me, role = "owner" }: { me?: { name: string; role: string }; role?: "owner" | "member" }) {
  const pathname = usePathname();

  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <aside className="side">
      <div className="brand">
        <div className="logo">
          {/* Logo utuh (shield + maskot + wordmark), sudah di-trim tepi transparannya. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- aset lokal tetap, ukuran pasti */}
          <img src="/brand/logo-mark.png" alt="MasivaStore" width={34} height={34} />
        </div>
        <div>
          <b>MasivaStore</b>
          <small>v2.0</small>
        </div>
      </div>

      <div className="navgroup">
        <div className="lbl">Panel</div>
        {NAV.filter((item) => !("adminOnly" in item) || item.adminOnly !== true || role === "owner").map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={active(item.href) ? "nav on" : "nav"}
            aria-current={active(item.href) ? "page" : undefined}
            style={{ textDecoration: "none" }}
          >
            <span className="ico">
              <Icon name={item.icon} />
            </span>
            <span>{item.label}</span>
          </Link>
        ))}
      </div>

      <div className="side-foot">
        <div className="who">
          <b>{me?.name ?? "Operator"}</b>
          <small>{me?.role ?? "pemilik"}</small>
        </div>
        <ThemeToggle />
      </div>
    </aside>
  );
}
