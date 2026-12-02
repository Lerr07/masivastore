// Uji lokal panel: jalankan terhadap BASE yang sudah hidup (default localhost:3100).
// node scripts/qa-local.mjs [base]
// Tidak ada dependensi; assert-based. Semua akun uji memakai email *@qa.local.
import http from "node:http";
import https from "node:https";

const BASE = process.argv[2] || "http://127.0.0.1:3100";
const J = { "Content-Type": "application/json" };
let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name} ${extra}`); }
};

async function req(path, opts = {}, cookie) {
  const r = await fetch(BASE + path, {
    ...opts,
    headers: { ...(opts.headers || {}), ...(cookie ? { cookie } : {}) },
    redirect: "manual",
  });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch {}
  return { status: r.status, body, text, headers: r.headers, cookie: (r.headers.get("set-cookie") || "").split(";")[0] };
}

const stamp = Date.now();
const email = `qa${stamp}@qa.local`;
const pw = "rahasia123";

console.log(`BASE ${BASE}`);
console.log("\n[1] halaman & aset");
{
  const login = await req("/login");
  ok("GET /login 200", login.status === 200, login.status);
  ok("logo webp dipakai", login.text.includes("/brand/logo-560.webp"));
  ok("tab aktif pakai kelas kontras", login.text.includes("login-tabs"));
  ok("cookie Secure TIDAK ada saat MC_HTTPS=0", !(/Secure/.test(login.headers.get("set-cookie") || "")));
}

console.log("\n[2] register → username dikembalikan");
let cookie = "";
let username = "";
{
  const r = await req("/api/auth/register", { method: "POST", headers: J, body: JSON.stringify({ name: "QA Lokal", email, password: pw }) });
  ok("register 200", r.status === 200, r.status);
  username = r.body?.user?.username ?? "";
  ok("respons memuat username", !!username, JSON.stringify(r.body));
  ok("username = local-part email", username === email.split("@")[0], username);
  cookie = r.cookie;
  ok("set-cookie mcm-sess", cookie.startsWith("mcm-sess="), cookie);
}

console.log("\n[3] /api/me ada (bukan 404)");
{
  const anon = await req("/api/me");
  ok("anon 401 JSON", anon.status === 401 && anon.body?.error === "belum masuk", anon.status);
  const me = await req("/api/me", {}, cookie);
  ok("login 200", me.status === 200, me.status);
  ok("user.username cocok", me.body?.user?.username === username, JSON.stringify(me.body));
  ok("tanpa pass_hash", !JSON.stringify(me.body || {}).includes("scrypt$"));
}

console.log("\n[4] password: kebijakan seragam 8");
{
  const short1 = await req("/api/account/password", { method: "POST", headers: J, body: JSON.stringify({ currentPassword: pw, newPassword: "pendek" }) }, cookie);
  ok("tolak < 8 (400)", short1.status === 400 && /minimal 8/.test(short1.body?.error || ""), `${short1.status} ${short1.body?.error}`);
  const wrong = await req("/api/account/password", { method: "POST", headers: J, body: JSON.stringify({ currentPassword: "salahbanget", newPassword: "rahasia456" }) }, cookie);
  ok("tolak password lama salah (401)", wrong.status === 401, wrong.status);
  const good = await req("/api/account/password", { method: "POST", headers: J, body: JSON.stringify({ currentPassword: pw, newPassword: "rahasia456" }) }, cookie);
  ok("terima 8 karakter (200)", good.status === 200, `${good.status} ${good.body?.error}`);
  const relogin = await req("/api/auth/login", { method: "POST", headers: J, body: JSON.stringify({ identifier: username, password: "rahasia456" }) });
  ok("login pakai password baru", relogin.status === 200, relogin.status);
}

// --- Proxy tiruan nginx: menambah IP asli di UJUNG X-Forwarded-For dan mengisi
// X-Real-IP, persis proxy_add_x_forwarded_for + $remote_addr. Tanpa ini, uji
// rate limit di lokal tak berarti (tanpa proxy, klien memang bebas memalsukan
// XFF — di produksi nginx yang menimpanya).
function nginxLike(port, target) {
  const u = new URL(target);
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const real = (req.socket.remoteAddress || "127.0.0.1").replace(/^::ffff:/, "");
      const xff = req.headers["x-forwarded-for"] ? `${req.headers["x-forwarded-for"]}, ${real}` : real;
      const up = (u.protocol === "https:" ? https : http).request(
        { host: u.hostname, port: u.port || (u.protocol === "https:" ? 443 : 80), path: req.url, method: req.method,
          headers: { ...req.headers, "x-real-ip": real, "x-forwarded-for": xff, host: u.host } },
        (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); },
      );
      up.on("error", () => { res.writeHead(502); res.end("proxy error"); });
      req.pipe(up);
    });
    srv.listen(port, "127.0.0.1", () => resolve(srv));
  });
}

const PROXY = "http://127.0.0.1:3101";
const proxy = await nginxLike(3101, BASE);
const viaProxy = async (path, opts = {}) => {
  const r = await fetch(PROXY + path, { ...opts, redirect: "manual" });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch {}
  return { status: r.status, body, headers: r.headers };
};

console.log("\n[5] rate limit tidak bisa dilewati X-Forwarded-For (lewat proxy ala nginx)");
{
  // 12 gagal login, XFF dipalsukan tiap kali; nginx-tiruan menambahkan IP asli di belakangnya.
  let codes = [];
  for (let i = 1; i <= 12; i++) {
    const r = await viaProxy("/api/auth/login", { method: "POST", headers: { ...J, "X-Forwarded-For": `4.4.4.${i}` }, body: JSON.stringify({ identifier: "qa-tidak-ada-" + i, password: "x" + i }) });
    codes.push(r.status);
  }
  const limited = codes.filter((c) => c === 429).length;
  ok("429 muncul (limit aktif)", limited > 0, codes.join(","));
  ok("tidak semua 401 (tidak tembus)", limited >= 2, codes.join(","));
}

console.log("\n[6] register limit 5 / 15 menit (lewat proxy)");
{
  const codes = [];
  for (let i = 0; i < 7; i++) {
    const r = await viaProxy("/api/auth/register", { method: "POST", headers: { ...J, "X-Forwarded-For": `7.7.7.${i}` }, body: JSON.stringify({ name: `fl${i}`, email: `flood${i}-${stamp}@qa.local`, password: pw }) });
    codes.push(r.status);
  }
  ok("429 setelah 5", codes.filter((c) => c === 429).length >= 2, codes.join(","));
}

console.log("\n[7] otorisasi lintas pengguna");
{
  const s = await req("/api/servers", {}, cookie);
  ok("/api/servers 200", s.status === 200, s.status);
  const host = await req("/api/hosts", {}, cookie);
  ok("/api/hosts 403 member", host.status === 403, host.status);
  const one = await req("/api/server/1/status", {}, cookie);
  ok("server id=1 403", one.status === 403, one.status);
  const users = await req("/api/users", { method: "POST", headers: J, body: "{}" }, cookie);
  ok("/api/users ditolak member", [401, 403, 405].includes(users.status), users.status);
  const top = await req("/api/topups/1", { method: "POST", headers: J, body: JSON.stringify({ action: "approve" }) }, cookie);
  ok("approve topup 403", top.status === 403, top.status);
}

console.log("\n[8] logout");
{
  const out = await req("/api/auth/logout", { method: "POST" }, cookie);
  ok("logout 200", out.status === 200, out.status);
  const after = await req("/api/me", {}, cookie);
  ok("sesi mati 401", after.status === 401, after.status);
}

proxy.close();
console.log(`\n${pass} ok, ${fail} fail`);
process.exit(fail ? 1 : 0);
