"use client";

// Halaman akun pengguna: info profil, ganti password sendiri, daftar sesi & keluar.
// Bisa dibuka oleh owner maupun member.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";

type SessionInfo = { ua: string | null; ip: string | null; created_at: string };

/** User-Agent mentah tidak bisa dibaca manusia. Ambil peramban + sistem saja. */
function deviceLabel(ua: string | null): string {
  if (!ua) return "Peramban tidak dikenal";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : /curl\//i.test(ua)
              ? "curl"
              : "Peramban lain";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad/.test(ua)
        ? "iOS"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  const headless = /HeadlessChrome/.test(ua) ? " (headless)" : "";
  return os ? `${browser} di ${os}${headless}` : `${browser}${headless}`;
}

type AccountPayload = {
  enabled: boolean;
  user: { uid: number; username: string; name: string; role: "owner" | "member"; email: string | null };
  sessions: SessionInfo[];
};

export default function AccountPage() {
  const { data, error, loading, reload } = useFetch<AccountPayload>("/api/account/sessions");
  const { show } = useToast();
  const router = useRouter();

  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [busyPw, setBusyPw] = useState(false);
  const [busySess, setBusySess] = useState(false);

  const authOn = data?.enabled ?? false;
  const hasAccount = (data?.user.uid ?? 0) > 0;

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw.length < 8) return show("password baru minimal 8 karakter", "err");
    if (newPw !== confirmPw) return show("konfirmasi password tidak cocok", "err");

    setBusyPw(true);
    try {
      const res = await jpost<{ revokedOthers?: number }>("/api/account/password", {
        currentPassword: curPw,
        newPassword: newPw,
      });
      setCurPw("");
      setNewPw("");
      setConfirmPw("");
      show(
        res.revokedOthers
          ? `password diperbarui (${res.revokedOthers} sesi lain diakhiri)`
          : "password diperbarui",
      );
      reload();
    } catch (err) {
      show(`gagal: ${(err as Error).message}`, "err");
    } finally {
      setBusyPw(false);
    }
  };

  const revokeOthers = async () => {
    setBusySess(true);
    try {
      const res = await jpost<{ revoked: number }>("/api/account/sessions");
      show(res.revoked ? `${res.revoked} sesi lain diakhiri` : "tidak ada sesi perangkat lain");
      reload();
    } catch (err) {
      show(`gagal: ${(err as Error).message}`, "err");
    } finally {
      setBusySess(false);
    }
  };

  const logout = async () => {
    await jpost("/api/auth/logout").catch(() => undefined);
    router.replace("/login");
    router.refresh();
  };

  return (
    <>
      <div className="ph">
        <div>
          <h1>Akun saya</h1>
          <p>Profil, password, dan sesi login aktif</p>
        </div>
        <div className="act">
          {authOn && hasAccount ? (
            <button type="button" className="d" onClick={() => void logout()}>
              Keluar
            </button>
          ) : null}
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={reload} /> : null}

      {data && !authOn ? (
        <div className="banner" role="status" style={{ marginBottom: 12 }}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3 2 21h20L12 3zM12 9v6M12 18h.01" />
          </svg>
          <div>
            <b>Mode login belum aktif (MC_AUTH≠1).</b> Saat ini panel terbuka tanpa sesi pengguna; ganti
            password dan daftar sesi aktif saat <code>MC_AUTH=1</code>.
          </div>
        </div>
      ) : null}

      <div className="ptero">
        <div className="ptero-main" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <Panel title="Ganti password" sub={loading ? "memuat…" : data?.user.username ?? ""}>
            <form className="pad" onSubmit={(e) => void changePassword(e)} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label className="login-field">
                <span>Password saat ini</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                  disabled={!authOn || !hasAccount || busyPw}
                  required
                />
              </label>
              <label className="login-field">
                <span>Password baru (minimal 8 karakter)</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  disabled={!authOn || !hasAccount || busyPw}
                  required
                />
              </label>
              <label className="login-field">
                <span>Ulangi password baru</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  disabled={!authOn || !hasAccount || busyPw}
                  required
                />
              </label>
              <div className="btns">
                <button type="submit" className="p" disabled={!authOn || !hasAccount || busyPw}>
                  {busyPw ? "Menyimpan…" : "Simpan password"}
                </button>
              </div>
            </form>
          </Panel>

          <Panel
            title="Sesi aktif"
            sub={data ? `${data.sessions.length} sesi` : ""}
            right={
              authOn && hasAccount && (data?.sessions.length ?? 0) > 1 ? (
                <button type="button" disabled={busySess} onClick={() => void revokeOthers()}>
                  {busySess ? "…" : "Akhiri sesi lain"}
                </button>
              ) : null
            }
          >
            {data?.sessions.length ? (
              <ul className="list">
                {data.sessions.map((s, idx) => (
                  <li key={`${s.created_at}-${idx}`}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {deviceLabel(s.ua)}
                      </div>
                      <small className="mut" title={s.ua ?? undefined}>
                        IP: {s.ip || "—"} · Masuk: {new Date(s.created_at).toLocaleString("id-ID")}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="pad">
                <span className="mut">{authOn ? "Belum ada sesi tercatat." : "Sesi tidak dicatat saat MC_AUTH mati."}</span>
              </div>
            )}
          </Panel>
        </div>

        <aside className="det-side">
          <Panel title="Profil">
            <div className="pad">
              <dl className="kv">
                <dt>Nama</dt>
                <dd>{data?.user.name ?? "—"}</dd>
                <dt>Username</dt>
                <dd className="mono">{data?.user.username ?? "—"}</dd>
                <dt>Email</dt>
                <dd className="mono">{data?.user.email ?? "belum diisi"}</dd>
                <dt>Peran</dt>
                <dd>{data?.user.role === "owner" ? "Pemilik panel" : "Pelanggan / Anggota"}</dd>
              </dl>
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}
