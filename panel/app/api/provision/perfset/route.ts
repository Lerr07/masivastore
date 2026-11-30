// GET /api/provision/perfset?software=fabric&mc=1.21.4 — template mod performa.
// Sama seperti versions: dijawab panel, bukan agent yang belum tentu ada.

import { NextResponse } from "next/server";
import { authEnabled, requireUser } from "@/lib/auth";
import { perfSet } from "@/lib/mcVersions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  if (authEnabled() && me.role !== "owner") {
    return NextResponse.json({ error: "khusus pemilik panel" }, { status: 403 });
  }

  const url = new URL(req.url);
  const software = url.searchParams.get("software") ?? "fabric";
  const mc = url.searchParams.get("mc") ?? "";
  try {
    return NextResponse.json(
      { items: await perfSet(software, mc) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
