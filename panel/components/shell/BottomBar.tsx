"use client";

// Bar bawah ponsel: navigasi utama + jalan masuk "butuh perhatian" di tengah
// (daftar server yang tidak hidup) — pembuatan server tinggal dari pintu panel Server.
// Hanya dirender di bawah 861px (CSS), sidebar desktop tetap pemilik navigasi.
// Tidak ada FAB mengambang: aksi utama duduk di dalam bar, jadi tidak pernah
// menutupi tombol baris terakhir tabel.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";

// Lima slot di ponsel. Owner memakai Backup dan pesanan lebih sering daripada
// Mods saat memeriksa malam hari; Mods tetap dijangkau dari detail server.
const TABS = [
  { href: "/", label: "Dashboard", icon: "dash" },
  { href: "/servers", label: "Servers", icon: "servers" },
  { href: "/servers?masalah=1", label: "Berhenti", icon: "warn", cta: true },
  { href: "/backups", label: "Backup", icon: "backups" },
  { href: "/account", label: "Akun", icon: "user" },
] as const;

export function BottomBar({ role = "owner" }: { role?: "owner" | "member" }) {
  const pathname = usePathname();
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const MEMBER_TABS = [
    { href: "/", label: "Dashboard", icon: "dash" },
    { href: "/servers", label: "Servers", icon: "servers" },
    { href: "/order", label: "Sewa", icon: "cart" },
    { href: "/billing", label: "Billing", icon: "wallet" },
    { href: "/account", label: "Akun", icon: "user" },
  ] as const;
  const tabs = role === "member" ? MEMBER_TABS : TABS;

  return (
    <nav className="tabbar" aria-label="Navigasi utama">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={[active(t.href) ? "on" : "", "cta" in t && t.cta ? "cta" : ""].filter(Boolean).join(" ")}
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
