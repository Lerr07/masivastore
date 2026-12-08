"use client";

// Halaman masuk. Dua kolom: panel merek (logo toko) + form.
// Akun dibuat lewat form Daftar (/api/auth/register).
//
// Aturan yang dipakai di file ini:
//  - Satu validator. Form memakai noValidate, jadi SEMUA pesan error datang dari
//    submit() dan tampil di .login-err. Pesan bawaan browser tidak pernah muncul.
//  - Satu nama produk: MasivaStore (dipakai juga di layout, sidebar, judul tab).
//  - Baris error punya tinggi tetap (.login-err-slot), jadi tombol utama tidak
//    bergeser saat pesan muncul/hilang.
//  - Lupa password tidak bisa dipulihkan sendiri (password di-hash), jadi tombolnya
//    menampilkan jalur yang benar: hubungi admin lewat WhatsApp.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

// supabase-js (~241 KB decoded) diimpor dinamis, bukan statis: tanpa kunci Supabase
// atau tanpa klik Google, chunk itu tidak pernah diunduh. Panel login tetap 8 chunk
// ringan; yang butuh OAuth saja yang membayarnya.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Nomor admin tempat reset password dilakukan manual. Kosong = tombol lupa
// password disembunyikan (lebih baik daripada tombol yang tidak mengarah ke mana pun).
const ADMIN_WA = process.env.NEXT_PUBLIC_ADMIN_WA ?? "";

function waResetLink(): string {
  const pesan =
    "Halo admin, saya lupa password panel MasivaStore. " +
    "Email/nama pengguna saya: ";
  return `https://wa.me/${ADMIN_WA.replace(/[^\d]/g, "")}?text=${encodeURIComponent(pesan)}`;
}

function Eye({ off }: { off: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
      <circle cx="12" cy="12" r="2.6" />
      {off ? <path d="M4 20 20 4" /> : null}
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [daftar, setDaftar] = useState(false);
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [caps, setCaps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Username dibuat server dari local-part email. Tanpa ditampilkan, pengguna
  // tidak tahu harus mengetik apa di kolom "Email atau nama pengguna".
  const [notice, setNotice] = useState<string | null>(null);
  // Tombol Google hanya muncul kalau panel punya kunci Supabase DAN provider
  // google aktif di project. Tombol mati lebih buruk daripada tidak ada tombol.
  const [google, setGoogle] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { external?: Record<string, boolean> } | null) => setGoogle(!!d?.external?.google))
      .catch(() => setGoogle(false));
  }, []);

  function trackCaps(e: React.KeyboardEvent) {
    // setState dengan nilai sama = React bail out, jadi hint tidak di-render ulang
    // setiap ketikan (dulu hint hilang di tengah mengetik karena re-render).
    const on = e.getModifierState?.("CapsLock") ?? false;
    setCaps((prev) => (prev === on ? prev : on));
  }

  function gantiMode(mode: "masuk" | "daftar") {
    setDaftar(mode === "daftar");
    setErr(null);
    setNotice(null);
    setPassword("");
    setShowPw(false);
  }

  async function signInGoogle() {
    const { supabaseBrowser } = await import("@/lib/supabase-browser");
    const supabase = supabaseBrowser();
    if (!supabase) return;
    setGoogleBusy(true);
    setErr(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setErr(error.message);
      setGoogleBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setErr(null);
    setNotice(null);

    if (daftar) {
      const email = identifier.trim().toLowerCase();
      if (!identifier.trim()) {
        setErr("Email belum diisi — contoh: nama@domain.com");
        return;
      }
      if (!EMAIL_RE.test(email)) {
        setErr("Format email belum benar — contoh: nama@domain.com");
        return;
      }
      if (password.length < 8) {
        setErr("Password minimal 8 karakter.");
        return;
      }
      setBusy(true);
      try {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, name: name.trim(), password }),
        });
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
          user?: { username?: string };
        };
        if (res.ok) {
          const uname = body.user?.username ?? email.split("@")[0];
          setDaftar(false);
          setPassword("");
          setNotice(`Akun dibuat. Nama pengguna: ${uname} — sekarang masuk.`);
          return;
        }
        setErr(body.error ?? "Gagal membuat akun.");
      } catch (e) {
        setErr((e as Error).message);
      }
      setBusy(false);
      return;
    }

    if (!identifier.trim()) {
      setErr("Email atau nama pengguna belum diisi.");
      return;
    }
    if (!password) {
      setErr("Password belum diisi.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      if (res.ok) {
        router.replace("/");
        router.refresh();
        return;
      }
      if (res.status === 401 && identifier.includes("@")) {
        const { supabaseBrowser } = await import("@/lib/supabase-browser");
        const supabase = supabaseBrowser();
        if (supabase) {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: identifier.trim().toLowerCase(),
            password,
          });
          if (!error && data.session?.access_token) {
            const ex = await fetch("/api/auth/supabase", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ access_token: data.session.access_token }),
            });
            if (ex.ok) {
              router.replace("/");
              router.refresh();
              return;
            }
            const exBody = (await ex.json().catch(() => ({}))) as { error?: string };
            setErr(exBody.error ?? "gagal menukar sesi Supabase");
            setBusy(false);
            return;
          }
        }
      }
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setErr(
        body.error ??
          "Email atau password salah. Kalau lupa password, hubungi admin lewat WhatsApp.",
      );
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  }

  const errorProps = err ? { "aria-invalid": true as const, "aria-describedby": "login-err" } : {};
  const bisaReset = ADMIN_WA.replace(/\D/g, "").length >= 8;

  return (
    <main className="login-wrap">
      <h1 className="sr-only">Masuk ke panel MasivaStore</h1>
      <div className="login-card">
        {/* Kolom merek: logo toko, bukan hiasan. Latar gelap karena asetnya
            memang dibuat untuk latar gelap (glow + partikel emas). */}
        <aside className="login-side">
          <img
            className="login-logo"
            src="/brand/logo-480.webp"
            alt="MasivaStore — server Minecraft"
            width={560}
            height={560}
            fetchPriority="high"
          />
          <p className="login-side-note">Panel klien server Minecraft</p>
        </aside>

        <form className="login-body" onSubmit={submit} aria-busy={busy} noValidate>
          {/* Toggle mode, bukan tablist: tidak ada panel yang di-switch, jadi
              aria-pressed jujur; pola tablist tanpa tabpanel hanya membingungkan AT. */}
          <div className="login-tabs" role="group" aria-label="Masuk atau daftar">
            <button
              type="button"
              aria-pressed={!daftar}
              onClick={() => gantiMode("masuk")}
            >
              Masuk
            </button>
            <button
              type="button"
              aria-pressed={daftar}
              onClick={() => gantiMode("daftar")}
            >
              Daftar
            </button>
          </div>

          {daftar ? (
            <label className="login-field">
              <span>Nama (opsional)</span>
              <input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (err) setErr(null);
                }}
                autoComplete="name"
                maxLength={60}
                autoFocus
              />
            </label>
          ) : null}

          <label className="login-field">
            <span>{daftar ? "Email" : "Email atau nama pengguna"}</span>
            <input
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value);
                if (err) setErr(null);
              }}
              type={daftar ? "email" : "text"}
              autoComplete={daftar ? "email" : "username"}
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={daftar ? "nama@domain.com" : "email atau nama pengguna"}
              autoFocus={!daftar}
              required
              {...errorProps}
            />
          </label>

          <div className="login-field">
            <label htmlFor="login-pw">Password</label>
            <div className="pw">
              <input
                id="login-pw"
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (err) setErr(null);
                }}
                onKeyDown={trackCaps}
                onKeyUp={trackCaps}
                onBlur={() => setCaps(false)}
                placeholder={daftar ? "Minimal 8 karakter" : "Password"}
                autoComplete={daftar ? "new-password" : "current-password"}
                minLength={daftar ? 8 : 6}
                required
                {...errorProps}
              />
              <button
                type="button"
                className="pw-toggle"
                onClick={() => setShowPw((v) => !v)}
                aria-pressed={showPw}
                aria-label={showPw ? "Sembunyikan password" : "Tampilkan password"}
              >
                <Eye off={showPw} />
              </button>
            </div>
            <span className={caps ? "hint caps" : "hint"} role="status">
              {caps ? "Caps Lock aktif" : daftar ? "Minimal 8 karakter" : "Kalau salah berulang, hubungi admin."}
            </span>
            {!daftar && bisaReset ? (
              <a className="login-forgot" href={waResetLink()} target="_blank" rel="noreferrer">
                Lupa password? Reset lewat admin
              </a>
            ) : null}
          </div>

          {/* Tinggi tetap: pesan muncul/hilang tanpa menggeser tombol utama. */}
          <div className="login-err-slot">
            {err ? (
              <p className="login-err" id="login-err" role="alert">
                {err}
              </p>
            ) : notice ? (
              <p className="login-ok" role="status">
                {notice}
              </p>
            ) : null}
          </div>

          <button className="p" type="submit" disabled={busy}>
            {busy ? (daftar ? "Membuat akun…" : "Memeriksa…") : daftar ? "Buat akun" : "Masuk"}
          </button>

          {google ? (
            <>
              <div className="login-or" aria-hidden="true">
                <i />
                <span>atau</span>
                <i />
              </div>
              <button
                type="button"
                className="login-google"
                onClick={signInGoogle}
                disabled={googleBusy}
                aria-busy={googleBusy}
              >
                <svg width="15" height="15" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.2 17.6 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-2.8-.4-4.1H24v8.3h12.7c-.3 2.1-1.6 5.2-4.6 7.3l7.6 5.9c4.5-4.2 6.8-10.3 6.8-17.4z" />
                  <path fill="#FBBC05" d="M10.4 28.7A14.6 14.6 0 0 1 9.6 24c0-1.6.3-3.2.8-4.7l-7.8-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.8-6.1z" />
                  <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.6-5.9c-2.1 1.4-4.8 2.4-8.2 2.4-6.4 0-11.7-3.7-13.6-9.8l-7.8 6.1C6.5 42.6 14.6 48 24 48z" />
                </svg>
                {googleBusy ? "Mengalihkan…" : daftar ? "Daftar dengan Google" : "Masuk dengan Google"}
              </button>
            </>
          ) : null}

          {daftar ? (
            <p className="login-note">
              Akun baru hanya melihat server miliknya sendiri. Butuh akses server teman? Minta
              pemiliknya menambahkan.
            </p>
          ) : (
            <p className="login-note">
              Belum punya akun?{" "}
              <button type="button" className="login-cta" onClick={() => gantiMode("daftar")}>
                Daftar dulu
              </button>{" "}
              — akun langsung aktif.
            </p>
          )}
        </form>
      </div>
    </main>
  );
}