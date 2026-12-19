// Daftar akun panel — satu route untuk picker "pemilik" dan halaman admin Users.
//
//   GET    /api/users          → semua akun + jumlah server + saldo (owner saja)
//   POST   /api/users          → buat akun {username,name,password,role,email?}
//   PATCH  /api/users          → ubah {id,name?,role?,email?,password?}
//   DELETE /api/users?id=      → hapus akun (server-nya dilepas, bukan dihapus)
//
// Hash password tidak pernah keluar dari DB.

import { NextResponse, type NextRequest } from "next/server";
import { hashPassword, requireUser } from "@/lib/auth";
import { audit, dbBalance, dbCreateUser, dbDeleteUser, dbListUsers, dbUpdateUser, dbUserById } from "@/lib/db";
import { dbListWingsServers } from "@/lib/wings-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function GET() {
  const who = await requireUser();
  if (!who || who.role !== "owner") return err("butuh login owner", 401);
  const servers = dbListWingsServers();
  return NextResponse.json({
    users: dbListUsers().map((u) => ({
      id: u.id,
      username: u.username,
      name: u.name,
      role: u.role,
      email: u.email ?? null,
      created_at: u.created_at,
      balance: dbBalance(u.id),
      servers: servers.filter((s) => s.owner_id === u.id).length,
    })),
  });
}

export async function POST(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const body = (await req.json().catch(() => ({}))) as {
    username?: string;
    name?: string;
    password?: string;
    role?: string;
    email?: string;
  };
  const username = String(body.username ?? "").trim().toLowerCase();
  if (!USERNAME_RE.test(username)) return err("username 3–32 karakter: huruf kecil, angka, . _ -");
  const password = String(body.password ?? "");
  if (password.length < 8) return err("password minimal 8 karakter");
  const email = String(body.email ?? "").trim().toLowerCase();
  if (email && !EMAIL_RE.test(email)) return err("email tidak valid");
  try {
    const u = dbCreateUser({
      username,
      name: String(body.name ?? "").trim() || username,
      passHash: hashPassword(password),
      role: body.role === "owner" ? "owner" : "member",
      email: email || null,
    });
    audit("panel.user.create", "user", "ok", { id: u.id, username, role: u.role });
    return NextResponse.json({ ok: true, id: u.id }, { status: 201 });
  } catch (e) {
    return err((e as Error).message);
  }
}

export async function PATCH(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const body = (await req.json().catch(() => ({}))) as {
    id?: number;
    name?: string;
    role?: string;
    email?: string | null;
    password?: string;
  };
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return err("id wajib");
  const row = dbUserById(id);
  if (!row) return err("akun tidak ada", 404);

  const patch: Parameters<typeof dbUpdateUser>[1] = {};
  if (body.name !== undefined) patch.name = String(body.name).trim();
  if (body.role !== undefined) patch.role = body.role === "owner" ? "owner" : "member";
  if (body.email !== undefined) patch.email = body.email ? String(body.email).trim().toLowerCase() : null;
  if (body.password !== undefined) {
    const pw = String(body.password);
    if (pw.length < 8) return err("password minimal 8 karakter");
    patch.passHash = hashPassword(pw);
  }
  // Owner terakhir tidak boleh diturunkan jadi member — panel bisa terkunci.
  if (row.role === "owner" && patch.role === "member") {
    const owners = dbListUsers().filter((u) => u.role === "owner").length;
    if (owners <= 1) return err("owner terakhir tidak bisa diturunkan perannya");
  }
  try {
    if (!dbUpdateUser(id, patch)) return err("tidak ada yang diubah");
    audit("panel.user.update", "user", "ok", { id, fields: Object.keys(patch) });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return err((e as Error).message);
  }
}

export async function DELETE(req: NextRequest) {
  const me = await requireUser();
  if (!me || me.role !== "owner") return err("hanya owner", 403);
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id)) return err("id wajib");
  if (id === me.uid) return err("tidak bisa menghapus akun sendiri");
  const r = dbDeleteUser(id);
  if (!r.ok) return err(r.reason ?? "gagal menghapus", 409);
  audit("panel.user.delete", "user", "ok", { id, releasedServers: r.released });
  return NextResponse.json({ ok: true, released: r.released });
}
