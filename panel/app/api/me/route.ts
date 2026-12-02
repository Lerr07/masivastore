// GET /api/me — identitas sesi yang sedang aktif. Dipakai klien untuk tahu siapa
// yang login tanpa membuka halaman akun (dulu rute ini tidak ada → 404 aneh).
import { NextResponse } from "next/server";
import { authEnabled, currentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!authEnabled()) {
    return NextResponse.json(
      { enabled: false, user: { uid: 0, username: "operator", name: "Operator", role: "owner" } },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  const me = await currentUser();
  if (!me) return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  return NextResponse.json({ enabled: true, user: me }, { headers: { "Cache-Control": "no-store" } });
}
