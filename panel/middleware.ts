import { NextResponse, type NextRequest } from "next/server";

// Gerbang tipis: hanya cek ADA/TIDAKNYA cookie, karena Edge runtime tidak punya
// node:crypto untuk memverifikasi HMAC. Verifikasi nyata ada di app/(panel)/layout.tsx
// dan requireUser() pada route API. Mati kecuali MC_AUTH=1.
const COOKIE = "mcm-sess";

export function middleware(req: NextRequest) {
  if (process.env.MC_AUTH !== "1") return NextResponse.next();

  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/login") || pathname.startsWith("/api/auth")) return NextResponse.next();
  // /api/remote/* = endpoint Wings (auth Bearer node di route handler, bukan cookie panel).
  if (pathname.startsWith("/api/remote/")) return NextResponse.next();
  // /api/cron/* = timer billing (auth header X-Billing-Token di route handler).
  if (pathname.startsWith("/api/cron/")) return NextResponse.next();
  // /api/client/* = API klien (auth API key Bearer di route handler).
  if (pathname.startsWith("/api/client/")) return NextResponse.next();
  if (req.cookies.get(COOKIE)?.value) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "belum masuk" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|brand|plans).*)"],
};
