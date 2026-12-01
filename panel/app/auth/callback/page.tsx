"use client";

// Halaman perantara OAuth Google → sesi panel.
// Supabase mengirim access_token (PKCE/hash). Token ditukar jadi sesi panel;
// kalau gagal, pengguna melihat alasannya di sini, bukan halaman kosong.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase-browser";

export default function AuthCallbackPage() {
  const router = useRouter();
  const [msg, setMsg] = useState("Memeriksa akun…");

  useEffect(() => {
    let alive = true;

    (async () => {
      const supabase = supabaseBrowser();
      if (!supabase) {
        setMsg("Supabase belum dikonfigurasi. Login Google tidak tersedia.");
        return;
      }

      // getSession() menunggu supabase-js menyelesaikan penukaran kode di URL.
      const { data, error } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (error || !token) {
        if (alive) setMsg(error?.message || "Tidak ada sesi dari Google. Coba masuk lagi.");
        return;
      }

      try {
        const res = await fetch("/api/auth/supabase", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ access_token: token }),
        });
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        if (res.ok) {
          router.replace("/");
          router.refresh();
          return;
        }
        if (alive) setMsg(body.error ?? "Gagal membuat sesi panel.");
      } catch (e) {
        if (alive) setMsg((e as Error).message);
      }
    })();

    return () => {
      alive = false;
    };
  }, [router]);

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="brand" style={{ padding: "0 0 14px" }}>
          <div className="logo">M</div>
          <div>
            <b>MasivaStore</b>
            <small>masuk dengan Google</small>
          </div>
        </div>
        <p className="mut" style={{ margin: 0 }}>{msg}</p>
        <p className="mut" style={{ margin: "12px 0 0" }}>
          <a href="/login">Kembali ke halaman masuk</a>
        </p>
      </div>
    </div>
  );
}
