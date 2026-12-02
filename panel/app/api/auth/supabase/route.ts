// POST /api/auth/supabase {access_token}
// Verifikasi token ke Supabase (bukan percaya klaim browser), lalu petakan via
// supabase_id (UUID tetap) atau email terkonfirmasi ke akun panel.
// Jika MC_SUPABASE_AUTO_USER=1, akun Supabase terkonfirmasi otomatis dibuatkan member.

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE, authEnabled, cookieOptions, createSession } from "@/lib/auth";
import { audit, dbCreateSupabaseMember, dbLinkSupabaseUser, dbUserByEmail, dbUserBySupabaseId } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SupaUser = {
  id?: string;
  email?: string;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  app_metadata?: { provider?: string };
  user_metadata?: { full_name?: string };
};

export async function POST(req: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: "Supabase belum dikonfigurasi di panel ini" }, { status: 503 });
  }

  let body: { access_token?: string };
  try {
    body = (await req.json()) as { access_token?: string };
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const token = String(body.access_token ?? "").trim();
  if (!token) return NextResponse.json({ error: "token kosong" }, { status: 400 });

  let user: SupaUser;
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: key, Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      audit("auth.supabase", null, "failed", { status: res.status });
      return NextResponse.json({ error: "token Supabase tidak valid" }, { status: 401 });
    }
    user = (await res.json()) as SupaUser;
  } catch {
    return NextResponse.json({ error: "tidak bisa menghubungi Supabase" }, { status: 502 });
  }

  const supaId = String(user.id ?? "").trim();
  const email = String(user.email ?? "").toLowerCase().trim();
  const confirmed = Boolean(user.email_confirmed_at || user.confirmed_at);
  if (!supaId || !email) {
    return NextResponse.json({ error: "akun Supabase tidak memiliki ID atau email" }, { status: 400 });
  }

  let panelUser = dbUserBySupabaseId(supaId);
  if (!panelUser) {
    if (!confirmed) {
      audit("auth.supabase", email, "failed", { reason: "email belum terkonfirmasi" });
      return NextResponse.json({ error: "email Supabase belum dikonfirmasi — cek kotak masukmu" }, { status: 403 });
    }
    const byEmail = dbUserByEmail(email);
    if (byEmail) {
      dbLinkSupabaseUser(byEmail.id, supaId);
      panelUser = { ...byEmail, supabase_id: supaId };
    } else if (process.env.MC_SUPABASE_AUTO_USER === "1") {
      panelUser = dbCreateSupabaseMember({
        supabaseId: supaId,
        email,
        name: String(user.user_metadata?.full_name ?? "").trim() || email.split("@")[0],
      });
      audit("auth.supabase.autouser", panelUser.username, "ok", { supabase_id: supaId });
    }
  }

  if (!panelUser) {
    audit("auth.supabase", email, "failed", { reason: "email belum terdaftar" });
    return NextResponse.json(
      { error: "Email ini belum terdaftar di panel — daftar dulu di halaman masuk." },
      { status: 403 },
    );
  }

  if (!authEnabled()) {
    return NextResponse.json({ error: "gerbang login tidak aktif (MC_AUTH≠1)" }, { status: 400 });
  }

  const ip =
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ||
    "local";
  const sessionToken = createSession(
    { uid: panelUser.id, username: panelUser.username, name: panelUser.name, role: panelUser.role },
    req.headers.get("user-agent"),
    ip,
  );
  (await cookies()).set(COOKIE, sessionToken, cookieOptions());
  audit("auth.supabase", panelUser.username, "ok", { ip, provider: user.app_metadata?.provider ?? "email" });

  return NextResponse.json(
    { ok: true, user: { name: panelUser.name, role: panelUser.role } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
