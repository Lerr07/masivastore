// GET /api/img?u=https://cdn.modrinth.com/... → gambar diteruskan same-origin.
// Ikon Modrinth kadang diblokir di jaringan klien; lewat panel selalu tampil.
import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";

const HOSTS = new Set(["cdn.modrinth.com"]);

export async function GET(req: NextRequest) {
  const raw = new URL(req.url).searchParams.get("u");
  if (!raw) return new NextResponse(null, { status: 400 });
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  if (!HOSTS.has(url.hostname)) return new NextResponse(null, { status: 403 });
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!res?.ok) return new NextResponse(null, { status: 502 });
  const buf = await res.arrayBuffer();
  return new NextResponse(buf, {
    headers: {
      "Content-Type": res.headers.get("content-type") ?? "image/png",
      "Cache-Control": "public, max-age=86400, immutable",
    },
  });
}
