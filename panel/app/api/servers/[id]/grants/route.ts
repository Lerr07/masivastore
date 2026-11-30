// GET  /api/servers/[id]/grants — daftar akses teman (khusus pemilik server / owner panel).
// POST /api/servers/[id]/grants — tambah/ubah akses teman atau cabut akses.
// Teman dicari berdasarkan username/email persis agar user tidak bisa menyisir daftar akun lain.
import { NextResponse } from "next/server";
import { canAccess, isServerManager, requireUser } from "@/lib/auth";
import {
  audit,
  dbFindUserByIdentifier,
  dbGrant,
  dbRevoke,
  dbServerGrants,
  dbServerOwnerId,
  dbUserById,
} from "@/lib/db";
import { findServer } from "@/lib/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });

  const { id } = await ctx.params;
  if (!canAccess(me, id, "view")) {
    return NextResponse.json({ error: "tidak punya akses ke server ini" }, { status: 403 });
  }

  const srv = await findServer(id);
  if (!srv) return NextResponse.json({ error: "server tidak terdaftar" }, { status: 404 });

  if (!isServerManager(me, id)) {
    return NextResponse.json({ canManage: false, owner: null, grants: [] }, { headers: { "Cache-Control": "no-store" } });
  }

  const ownerId = dbServerOwnerId(id);
  const ownerRow = ownerId ? dbUserById(ownerId) : null;
  const owner = ownerRow ? { id: ownerRow.id, username: ownerRow.username, name: ownerRow.name } : null;

  return NextResponse.json(
    { canManage: true, owner, grants: dbServerGrants(id) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

type Body = { op?: "grant" | "revoke"; identifier?: string; role?: string; userId?: number };

export async function POST(req: Request, ctx: Ctx) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });

  const { id } = await ctx.params;
  if (!isServerManager(me, id)) {
    return NextResponse.json({ error: "hanya pemilik server yang boleh mengatur akses" }, { status: 403 });
  }

  const srv = await findServer(id);
  if (!srv) return NextResponse.json({ error: "server tidak terdaftar" }, { status: 404 });

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }

  if (body.op === "revoke") {
    const userId = Number(body.userId ?? 0);
    if (!userId) return NextResponse.json({ error: "userId tidak valid" }, { status: 400 });
    dbRevoke(userId, id);
    audit("server.revoke", srv.name, "ok", { serverId: id, userId, by: me.username });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }

  const identifier = String(body.identifier ?? "").trim().toLowerCase();
  if (!identifier) return NextResponse.json({ error: "isi username atau email teman" }, { status: 400 });

  const target = dbFindUserByIdentifier(identifier);
  if (!target) {
    return NextResponse.json({ error: "akun tidak ditemukan — cek username atau email yang tepat" }, { status: 404 });
  }
  const ownerId = dbServerOwnerId(id);
  if (target.id === me.uid || target.id === ownerId || target.role === "owner") {
    return NextResponse.json({ error: "akun tersebut sudah punya akses penuh ke server ini" }, { status: 400 });
  }

  const role = body.role === "operator" ? "operator" : "viewer";
  dbGrant(target.id, id, role);
  audit("server.grant", srv.name, "ok", { serverId: id, target: target.username, role, by: me.username });
  return NextResponse.json(
    { ok: true, grant: { user_id: target.id, username: target.username, name: target.name, role } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
