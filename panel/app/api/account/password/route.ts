// POST /api/account/password — ganti password sendiri + cabut sesi perangkat lain.
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE, authEnabled, hashPassword, requireUser, tokenHash, verifyPassword } from "@/lib/auth";
import { audit, dbDeleteOtherSessions, dbUpdatePassword, dbUserById } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!authEnabled()) {
    return NextResponse.json({ error: "mode autentikasi belum aktif (MC_AUTH≠1)" }, { status: 400 });
  }
  const me = await requireUser();
  if (!me || me.uid <= 0) {
    return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  }

  let body: { currentPassword?: string; newPassword?: string };
  try {
    body = (await req.json()) as { currentPassword?: string; newPassword?: string };
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  const currentPassword = String(body.currentPassword ?? "");
  const newPassword = String(body.newPassword ?? "");
  if (newPassword.length < 8) {
    return NextResponse.json({ error: "password baru minimal 8 karakter" }, { status: 400 });
  }

  const row = dbUserById(me.uid);
  if (!row || !verifyPassword(currentPassword, row.pass_hash)) {
    audit("auth.password", me.username, "failed");
    return NextResponse.json({ error: "password saat ini salah" }, { status: 401 });
  }

  dbUpdatePassword(me.uid, hashPassword(newPassword));
  const tok = (await cookies()).get(COOKIE)?.value ?? "";
  const revoked = tok ? dbDeleteOtherSessions(me.uid, tokenHash(tok)) : 0;
  audit("auth.password", me.username, "ok", { revokedOthers: revoked });
  return NextResponse.json({ ok: true, revokedOthers: revoked }, { headers: { "Cache-Control": "no-store" } });
}
