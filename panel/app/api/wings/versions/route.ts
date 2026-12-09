// GET /api/wings/versions?software=paper|purpur|vanilla|bedrock → { versions }
// Daftar versi MC untuk dropdown pemesanan (tanpa perlu server dulu).

import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { listVersions } from "@/lib/mcVersions";
import { ORDER_KINDS } from "@/lib/orderKinds";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  const wanted = new URL(req.url).searchParams.get("software") ?? "paper";
  const known = ORDER_KINDS.find((k) => k.software === wanted);
  if (!known) return NextResponse.json({ error: "software tidak dikenal" }, { status: 400 });
  try {
    return NextResponse.json({ software: known.software, versions: await listVersions(known.software) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
