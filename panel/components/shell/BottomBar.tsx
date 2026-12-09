"use client";

// Bar bawah ponsel: Dashboard, Servers, Billing, Eggs/Node (admin), Akun.
// Hanya tampil di bawah 861px (CSS).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";

const TABS = [
  { href: "/", label: "Dashboard", icon: "dash" },
  { href: "/servers", label: "Servers", icon: "servers" },
  { href: "/billing", label: "Billing", icon: "wallet" },
  { href: "/eggs", label: "Eggs", icon: "mods", adminOnly: true },
  { href: "/node", label: "Node", icon: "agent", adminOnly: true },
  { href: "/account", label: "Akun", icon: "user" },
] as const;

export function BottomBar({ role = "owner" }: { role?: "owner" | "member" }) {
  const pathname = usePathname();
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <nav className="tabbar" aria-label="Navigasi utama">
      {TABS.filter((t) => !("adminOnly" in t) || t.adminOnly !== true || role === "owner").map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={active(t.href) ? "on" : ""}
          aria-current={active(t.href) ? "page" : undefined}
          style={{ textDecoration: "none" }}
        >
          <Icon name={t.icon} />
          <span>{t.label}</span>
        </Link>
      ))}
    </nav>
  );
}
