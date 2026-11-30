// GET /api/provision/versions?software=fabric — daftar versi dari panel sendiri.
// Tidak butuh agent, jadi wizard bisa dipakai walau belum ada satu server pun.

import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { listVersions } from "@/lib/mcVersions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await requireUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });

  const software = new URL(req.url).searchParams.get("software") ?? "vanilla";
  try {
    return NextResponse.json(
      { versions: await listVersions(software) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
