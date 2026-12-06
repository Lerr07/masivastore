// Proxy ikon mod: browser klien sering gagal memuat cdn.modrinth.com langsung
// (jaringan di balik NAT/ISP yang sama), jadi panel mengambil gambarnya server-side.
// Hanya untuk host cdn.modrinth.com — URL lain ditolak (SSRF guard).

import { NextResponse } from "next/server";

export const runtime = "nodejs";

const ALLOWED_HOST = "cdn.modrinth.com";

export async function GET(req: Request) {
  // searchParams.get() sudah men-decode sekali — cukup.
  const raw = new URL(req.url).searchParams.get("url") ?? "";
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return new NextResponse("bad url", { status: 400 });
  }
  if (target.protocol !== "https:" || target.hostname !== ALLOWED_HOST) {
    return new NextResponse("host tidak diizinkan", { status: 403 });
  }

  // Rebuild URL dari parsed — fetch ke href hasil parse memicu 400 di Node
  // (production) untuk URL yang habis di-decode; format eksplisit lebih aman.
  const upstream = await fetch(target.origin + target.pathname + target.search, {
    headers: { "User-Agent": "mc-dash-panel/1.0 (+mod icons)" },
  }).catch(() => null);
  if (!upstream || !upstream.ok) {
    return new NextResponse("gagal memuat ikon", { status: 502 });
  }

  const type = upstream.headers.get("content-type") ?? "image/webp";
  return new NextResponse(upstream.body, {
    headers: { "content-type": type, "cache-control": "public, max-age=86400" },
  });
}