// Pengguna satu server (tab Users) — akses tambahan untuk user lain.
//   GET    /api/wings/users?uuid=...        → daftar grant + kandidat
//   POST   /api/wings/users {uuid,user_id,role}
//   DELETE /api/wings/users?uuid=...&user_id=...
//
// Beda dengan /api/users (daftar akun untuk wizard): yang ini hanya menampilkan
// siapa punya akses ke server TERTENTU.

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { audit, dbGrant, dbListUsers, dbRevoke, dbServerGrants, dbUserById } from "@/lib/db";
import { dbFindWingsServer } from "@/lib/wings-db";
import { canAccess, isOwner } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

function srv(uuid: string | null, me: Parameters<typeof canAccess>[0]) {
  if (!uuid) return null;
  const s = dbFindWingsServer(uuid);
  if (!s) return null;
  if (!canAccess(me, s)) return "denied" as const;
  return s;
}

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const uuid = new URL(req.url).searchParams.get("uuid");
  const s = srv(uuid, me);
  if (s === "denied") return err("bukan server Anda", 403);
  if (!s) return err("server tidak ada", 404);
  return NextResponse.json({
    grants: dbServerGrants(uuid!),
    // Kandidat: admin melihat semua akun; pemilik server hanya akun member
    // (tak ada gunanya membagikan akses ke admin lain — mereka sudah bisa semua).
    candidates: isOwner(me)
      ? dbListUsers().map((u) => ({ id: u.id, username: u.username, name: u.name, role: u.role }))
      : s && s.owner_id === me.uid
        ? dbListUsers()
            .filter((u) => u.role !== "owner" && u.id !== me.uid)
            .map((u) => ({ id: u.id, username: u.username, name: u.name, role: u.role }))
        : [],
  });
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const body = (await req.json().catch(() => ({}))) as { uuid?: string; user_id?: number; role?: string };
  const s = srv(body.uuid ?? null, me);
  if (s === "denied") return err("bukan server Anda", 403);
  if (!s) return err("server tidak ada", 404);
  // Membagikan akses orang lain = wewenang pemilik server/admin, bukan operator.
  if (!isOwner(me) && s.owner_id !== me.uid) return err("hanya pemilik server bisa menambah pengguna", 403);

  const role = body.role === "viewer" ? "viewer" : "operator";
  // Klien mengetik username (bukan memilih dari daftar akun): panel yang
  // mencari akunnya, jadi daftar pengguna tidak bocor ke halaman klien.
  const wanted = String((body as { username?: string }).username ?? "").trim().toLowerCase();
  let uid = Number(body.user_id);
  if (!Number.isInteger(uid) || uid <= 0) {
    const hit = wanted ? dbListUsers().find((u) => u.username.toLowerCase() === wanted) : undefined;
    if (!hit) return err("username tidak ditemukan", 404);
    uid = hit.id;
  }
  const u = dbUserById(uid);
  if (!u) return err("akun tidak ada", 404);
  if (u.id === s.owner_id) return err("akun itu sudah pemilik server");

  dbGrant(uid, body.uuid!, role);
  audit("wings.server.grant", body.uuid!, "ok", { user: u.username, role });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const me = await requireUser();
  if (!me) return err("belum masuk", 401);
  const url = new URL(req.url);
  const uuid = url.searchParams.get("uuid");
  const uid = Number(url.searchParams.get("user_id"));
  const s = srv(uuid, me);
  if (s === "denied") return err("bukan server Anda", 403);
  if (!s) return err("server tidak ada", 404);
  if (!isOwner(me) && s.owner_id !== me.uid) return err("hanya pemilik server bisa mencabut akses", 403);
  if (!Number.isInteger(uid)) return err("user_id wajib");

  dbRevoke(uid, uuid!);
  audit("wings.server.revoke", uuid!, "ok", { user_id: uid });
  return NextResponse.json({ ok: true });
}
