// Jejak aktivitas satu server untuk tab Activity di halaman detail.
// GET /api/wings/activity?uuid=...&limit=100
//
// Sumbernya tabel audit panel (aksi panel + jadwal), bukan log Wings: Wings
// build ini tak menyimpan riwayat per server, dan log konsol sudah ada di tab
// Console. Yang dicari di tab Activity justru "siapa melakukan apa kapan".

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { dbServerAudit } from "@/lib/db";
import { dbFindWingsServer } from "@/lib/wings-db";
import { canAccess } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const url = new URL(req.url);
  const uuid = url.searchParams.get("uuid");
  if (!uuid) return NextResponse.json({ error: "uuid wajib" }, { status: 400 });
  const s = dbFindWingsServer(uuid);
  if (!s) return NextResponse.json({ error: "server tidak ada" }, { status: 404 });
  if (!canAccess(me, s)) return NextResponse.json({ error: "bukan server Anda" }, { status: 403 });

  const limit = Number(url.searchParams.get("limit") ?? 100);
  return NextResponse.json(
    { rows: dbServerAudit(uuid, limit) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
