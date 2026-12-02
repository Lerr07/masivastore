// POST /api/auth/register {email, name, password}
// Pendaftaran mandiri untuk klien toko: buat akun member lokal lalu langsung beri sesi.
// Member hanya melihat server miliknya sendiri (lihat canAccess di lib/auth).

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE, authEnabled, cookieOptions, createSession, hashPassword } from "@/lib/auth";
import { audit, dbCreateMember, dbUserByEmail } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Batas kasar per IP: 5 akun baru / 15 menit. Menahan pendaftaran massal otomatis. */
const NEW_ACCOUNTS = new Map<string, { n: number; until: number }>();
const WINDOW_MS = 15 * 60_000;
const MAX_NEW = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function ipOf(req: Request): string {
  // XFF = "<klien-spoof-bebas>, ..., <ip-asli ditambah nginx>". Entri PERTAMA bisa
  // ditulis klien sendiri; hanya yang TERAKHIR berasal dari proxy kita.
  const xff = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
  return req.headers.get("x-real-ip")?.trim() || xff || "local";
}

export async function POST(req: Request) {
  if (!authEnabled()) {
    return NextResponse.json({ error: "gerbang login tidak aktif (MC_AUTH≠1)" }, { status: 400 });
  }

  let body: { email?: string; name?: string; password?: string };
  try {
    body = (await req.json()) as { email?: string; name?: string; password?: string };
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const name = String(body.name ?? "").trim();
  const password = String(body.password ?? "");

  if (!EMAIL_RE.test(email) || email.length > 160) {
    return NextResponse.json({ error: "format email tidak valid" }, { status: 400 });
  }
  if (password.length < 8 || password.length > 200) {
    return NextResponse.json({ error: "password minimal 8 karakter" }, { status: 400 });
  }
  if (name.length > 60) {
    return NextResponse.json({ error: "nama terlalu panjang (maks 60)" }, { status: 400 });
  }

  const ip = ipOf(req);
  const now = Date.now();
  const hit = NEW_ACCOUNTS.get(ip);
  if (hit && hit.until > now && hit.n >= MAX_NEW) {
    return NextResponse.json({ error: "terlalu banyak pendaftaran dari jaringan ini — coba lagi nanti" }, { status: 429 });
  }
  if (dbUserByEmail(email)) {
    return NextResponse.json({ error: "email sudah terdaftar — masuk saja" }, { status: 409 });
  }

  let user;
  try {
    user = dbCreateMember({ email, name, passHash: hashPassword(password) });
  } catch (e) {
    audit("auth.register", email, "failed", { ip, error: (e as Error).message });
    return NextResponse.json({ error: "email sudah terdaftar — masuk saja" }, { status: 409 });
  }

  if (!hit || hit.until < now) NEW_ACCOUNTS.set(ip, { n: 1, until: now + WINDOW_MS });
  else hit.n += 1;

  const token = createSession(
    { uid: user.id, username: user.username, name: user.name, role: user.role },
    req.headers.get("user-agent"),
    ip,
  );
  (await cookies()).set(COOKIE, token, cookieOptions());
  audit("auth.register", user.username, "ok", { ip });

  // username adalah turunan email (local-part), jadi klien tidak akan pernah
  // menebaknya kalau tidak dikirim balik. Email juga diterima saat login.
  return NextResponse.json(
    { ok: true, user: { username: user.username, name: user.name, role: user.role } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
