// GET /api/audit — jejak aksi terakhir (tambah/hapus/purge server, provisioning).
// Sebelumnya tidak ada catatan apa pun: aksi destruktif hilang tanpa jejak.

import { NextResponse } from "next/server";
import { authEnabled, requireUser } from "@/lib/auth";
import { dbReapStaleJobs, dbRecentAudit } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (authEnabled() && me.role !== "owner") {
    return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });
  }

  const limit = Number(new URL(req.url).searchParams.get("limit") ?? 50);
  dbReapStaleJobs();
  return NextResponse.json(
    { items: dbRecentAudit(Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 200) : 50) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
