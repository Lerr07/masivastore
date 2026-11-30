import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Hapus baris sesi di DB, bukan cuma cookie: token lama tidak boleh tetap valid.
export async function POST() {
  await destroySession();
  return NextResponse.json({ ok: true });
}
