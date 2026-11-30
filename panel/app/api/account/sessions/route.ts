// GET  /api/account/sessions — profil akun sendiri + daftar sesi aktif.
// POST /api/account/sessions — akhiri semua sesi perangkat lain (sesi ini tetap hidup).
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE, authEnabled, requireUser, tokenHash } from "@/lib/auth";
import { audit, dbDeleteOtherSessions, dbListUserSessions, dbUserById } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });

  const row = me.uid > 0 ? dbUserById(me.uid) : null;
  const sessions = me.uid > 0 ? dbListUserSessions(me.uid) : [];
  return NextResponse.json(
    {
      enabled: authEnabled(),
      user: {
        uid: me.uid,
        username: me.username,
        name: me.name,
        role: me.role,
        email: row?.email ?? null,
      },
      sessions,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST() {
  if (!authEnabled()) {
    return NextResponse.json({ error: "mode autentikasi belum aktif (MC_AUTH≠1)" }, { status: 400 });
  }
  const me = await requireUser();
  if (!me || me.uid <= 0) {
    return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  }

  const tok = (await cookies()).get(COOKIE)?.value ?? "";
  if (!tok) return NextResponse.json({ error: "sesi tidak ditemukan" }, { status: 401 });

  const revoked = dbDeleteOtherSessions(me.uid, tokenHash(tok));
  audit("auth.sessions", me.username, "ok", { revokedOthers: revoked });
  return NextResponse.json({ ok: true, revoked }, { headers: { "Cache-Control": "no-store" } });
}
