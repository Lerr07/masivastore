"use client";

// Navigasi memakai URL sebagai state (usePathname), bukan variabel global VIEW.
// Sidebar membaca provider yang sama dengan halaman: tidak ada polling kedua.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useServers } from "@/components/providers/ServersProvider";
import { isOn } from "@/lib/format";
import { Icon } from "./Icon";
import { ThemeToggle } from "./ThemeToggle";

const NAV = [
  { href: "/", label: "Dashboard", icon: "dash" },
  { href: "/servers", label: "Servers", icon: "servers" },
  { href: "/mods", label: "Mods / Plugins", icon: "mods" },
  { href: "/backups", label: "Backups", icon: "backups" },
  { href: "/add", label: "Node", icon: "agent" },
  { href: "/account", label: "Akun saya", icon: "user" },
  { href: "/order", label: "Sewa server", icon: "cart" },
  { href: "/billing", label: "Billing", icon: "wallet" },
  { href: "/orders", label: "Pesanan", icon: "inbox" },
  { href: "/topups", label: "Saldo masuk", icon: "wallet" },
] as const;

// `me` diisi layout dari sesi login; tanpa auth (MC_AUTH bukan 1) tetap seperti dulu.
export function Sidebar({ me, role = "owner" }: { me?: { name: string; role: string }; role?: "owner" | "member" }) {
  const pathname = usePathname();
  const { rows } = useServers();

  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  // Member juga mengurus mod dan backup server miliknya; API /api/server/[id]
  // sudah memeriksa grant per server, jadi pintu ini aman dibuka.
  // /orders memuat tombol Setujui/Tolak milik owner, jadi tetap pintu owner;
  // member melihat riwayat pesanannya di /billing (mutasi saldo per pesanan).
  const MEMBER_NAV = ["/", "/servers", "/mods", "/backups", "/order", "/billing", "/account"];
  const nav =
    role === "member"
      ? NAV.filter((i) => MEMBER_NAV.includes(i.href))
      : NAV.filter((i) => i.href !== "/order" && i.href !== "/billing");

  // Drawer ponsel: navigasi lengkap, karena sidebar disembunyikan di bawah 861px.
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  return (
    <aside className="side">
      <div className="brand">
        <div className="logo">M</div>
        <div>
          <b>MasivaStore</b>
          <small>v2.0</small>
        </div>
      </div>

      <div className="navgroup">
        <div className="lbl">Panel</div>
        {nav.map((item) => (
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
            {item.href === "/servers" ? <span className="badge">{rows.length}</span> : null}
          </Link>
        ))}
      </div>

      <div className="navgroup">
        <div className="lbl">Server</div>
        <div className="srvlist">
          {rows.map((row) => (
            <Link
              key={row.id}
              href={`/servers/${encodeURIComponent(row.id)}`}
              className="s"
              style={{ textDecoration: "none" }}
              title={row.error ?? row.name}
            >
              <span className={`dot ${isOn(row.status) ? "on" : row.error ? "bad" : ""}`} aria-hidden="true" />
              <span className="sr-only">
                {isOn(row.status) ? "hidup" : row.error ? "tak terjangkau" : "berhenti"}
              </span>
              <span className="sname">{row.name}</span>
            </Link>
          ))}
          {rows.length === 0 ? <span className="mut" style={{ padding: "4px 9px" }}>belum ada server</span> : null}
        </div>
      </div>

      <div className="side-foot">
        {/* Di ponsel navbar bawah dipakai 5 slot (CTA tengah), jadi Node
            tinggal di bar atas sebagai ikon. Desktop sudah punya di navgroup. */}
        {role === "owner" ? (
          <>
            {/* Di ponsel navgroup disembunyikan, jadi pesanan dan saldo masuk
                harus punya pintu di bar atas — kalau tidak, halaman itu tidak
                bisa dijangkau sama sekali dari layar sempit. */}
            <Link href="/orders" className="iconbtn mob-only" aria-label="Pesanan" title="Pesanan" style={{ textDecoration: "none" }}>
              <Icon name="inbox" />
            </Link>
            <Link href="/topups" className="iconbtn mob-only" aria-label="Saldo masuk" title="Saldo masuk" style={{ textDecoration: "none" }}>
              <Icon name="wallet" />
            </Link>
            <Link href="/add" className="iconbtn mob-only" aria-label="Node" title="Node" style={{ textDecoration: "none" }}>
              <Icon name="agent" />
            </Link>
          </>
        ) : null}
        <ThemeToggle />
        <Link href="/account" className="me" style={{ textDecoration: "none", color: "inherit" }}>
          <span className="avatar" title={me?.name ?? "Farrel"}>
            {(me?.name ?? "Farrel")
              .split(/\s+/)
              .map((w) => w[0])
              .join("")
              .slice(0, 2)
              .toUpperCase()}
          </span>
          <span className="me-nm">
            {me?.name ?? "Farrel"}
            <small>{me?.role ?? "operator"}</small>
          </span>
        </Link>
      </div>

      {/* Panel hamburger ponsel: hanya dua pintu yang tidak ada di tabbar bawah
          (Mods/Plugins dan Backups). Sisanya sudah ada di tabbar. */}
      {open ? (
        <div className="navgroup mob-menu" id="mob-nav">
          <div className="lbl">Kelola</div>
          {nav
            .filter((i) => i.href === "/mods" || i.href === "/backups")
            .map((item) => (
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
      ) : null}
      <button
        type="button"
        className="iconbtn hamburger"
        aria-label="Menu"
        aria-expanded={open}
        aria-controls="mob-nav"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? (
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        )}
      </button>
    </aside>
  );
}
