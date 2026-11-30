// GET /api/users — daftar akun untuk pemilih "pemilik" di wizard.
// Hash password tidak pernah keluar dari DB.

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { dbListUsers } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireUser();
  if (!who || who.role !== "owner") {
    return NextResponse.json({ error: "butuh login owner" }, { status: 401 });
  }
  return NextResponse.json({
    users: dbListUsers().map((u) => ({ id: u.id, username: u.username, name: u.name, role: u.role, email: u.email ?? null })),
  });
}
