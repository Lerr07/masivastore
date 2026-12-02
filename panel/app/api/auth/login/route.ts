// POST /api/auth/login {username, password} → set cookie sesi (token opaque, DB menyimpan hash).
// Pesan gagal sengaja tidak membedakan "user tidak ada" dan "password salah".

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE, authEnabled, cookieOptions, createSession, verifyPassword } from "@/lib/auth";
import { audit, dbUserByEmail, dbUserByUsername } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Batas kasar per IP: 10 gagal / 15 menit. Cukup menahan tebak-password otomatis. */
const FAILS = new Map<string, { n: number; until: number }>();
const WINDOW_MS = 15 * 60_000;
const MAX_FAILS = 10;

function ipOf(req: Request): string {
  // XFF = "<klien-spoof-bebas>, ..., <ip-asli ditambah nginx>". Entri PERTAMA bisa
  // ditulis klien sendiri; hanya yang TERAKHIR berasal dari proxy kita.
  const xff = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
  return req.headers.get("x-real-ip")?.trim() || xff || "local";
}

function throttled(ip: string): boolean {
  const hit = FAILS.get(ip);
  return !!hit && hit.n >= MAX_FAILS && hit.until > Date.now();
}

function noteFail(ip: string): void {
  const now = Date.now();
  const hit = FAILS.get(ip);
  if (!hit || hit.until < now) FAILS.set(ip, { n: 1, until: now + WINDOW_MS });
  else hit.n += 1;
}

export async function POST(req: Request) {
  if (!authEnabled()) {
    return NextResponse.json({ error: "gerbang login tidak aktif (MC_AUTH≠1)" }, { status: 400 });
  }

  let body: { username?: string; email?: string; identifier?: string; password?: string };
  try {
    body = (await req.json()) as { username?: string; email?: string; identifier?: string; password?: string };
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const ip = ipOf(req);
  if (throttled(ip)) {
    return NextResponse.json({ error: "terlalu banyak percobaan — coba lagi nanti" }, { status: 429 });
  }

  // Satu kolom untuk dua bentuk: "nama@domain" dicari sebagai email, sisanya username.
  const identifier = String(body.identifier ?? body.username ?? body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const user = identifier
    ? identifier.includes("@")
      ? dbUserByEmail(identifier)
      : dbUserByUsername(identifier)
    : null;

  if (!user || !verifyPassword(password, user.pass_hash)) {
    noteFail(ip);
    audit("auth.login", identifier || null, "failed", { ip });
    return NextResponse.json({ error: "nama pengguna atau password salah" }, { status: 401 });
  }

  FAILS.delete(ip);
  const token = createSession(
    { uid: user.id, username: user.username, name: user.name, role: user.role },
    req.headers.get("user-agent"),
    ip,
  );
  (await cookies()).set(COOKIE, token, cookieOptions());
  audit("auth.login", user.username, "ok", { ip });
  return NextResponse.json(
    { ok: true, user: { name: user.name, role: user.role } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
