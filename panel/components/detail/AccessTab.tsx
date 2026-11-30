"use client";

// Tab Akses teman: pemilik server bisa membagikan akses ke teman (operator atau viewer)
// berdasarkan username/email persis — tanpa daftar semua akun di platform.

import { useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";
import type { ServerRow } from "@/lib/types";

type GrantItem = { user_id: number; username: string; name: string; role: "operator" | "viewer" };
type Payload = {
  canManage: boolean;
  owner: { id: number; username: string; name: string } | null;
  grants: GrantItem[];
};

export function AccessTab({ row }: { row: ServerRow }) {
  const url = `/api/servers/${encodeURIComponent(row.id)}/grants`;
  const { data, error, loading, reload } = useFetch<Payload>(url);
  const { show } = useToast();

  const [identifier, setIdentifier] = useState("");
  const [role, setRole] = useState<"operator" | "viewer">("viewer");
  const [busy, setBusy] = useState(false);

  const addGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || busy) return;
    setBusy(true);
    try {
      const res = await jpost<{ grant: GrantItem }>(url, {
        op: "grant",
        identifier: identifier.trim(),
        role,
      });
      show(`akses ${res.grant.username} (${res.grant.role}) disimpan`);
      setIdentifier("");
      reload();
    } catch (err) {
      show(`gagal: ${(err as Error).message}`, "err");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (g: GrantItem) => {
    if (busy) return;
    setBusy(true);
    try {
      await jpost(url, { op: "revoke", userId: g.user_id });
      show(`akses ${g.username} dicabut`);
      reload();
    } catch (err) {
      show(`gagal: ${(err as Error).message}`, "err");
    } finally {
      setBusy(false);
    }
  };

  const toggleRole = async (g: GrantItem) => {
    if (busy) return;
    const nextRole = g.role === "operator" ? "viewer" : "operator";
    setBusy(true);
    try {
      await jpost(url, { op: "grant", identifier: g.username, role: nextRole });
      show(`${g.username} sekarang ${nextRole}`);
      reload();
    } catch (err) {
      show(`gagal: ${(err as Error).message}`, "err");
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={reload} />;

  if (!loading && data && !data.canManage) {
    return (
      <Panel title="Akses teman">
        <div className="pad">
          <span className="mut">Hanya pemilik server yang bisa melihat dan mengatur akses teman.</span>
        </div>
      </Panel>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Panel title="Tambah akses teman" sub={data?.owner ? `pemilik: ${data.owner.username}` : "belum ada pemilik"}>
        <form className="pad" onSubmit={(e) => void addGrant(e)} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label className="login-field">
            <span>Username atau email teman</span>
            <input
              type="text"
              placeholder="mis. budi atau budi@gmail.com"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              disabled={busy}
              required
            />
          </label>
          <label className="login-field">
            <span>Peran di server ini</span>
            <select value={role} onChange={(e) => setRole(e.target.value as "operator" | "viewer")} disabled={busy}>
              <option value="viewer">Viewer — hanya lihat status, pemain, & console</option>
              <option value="operator">Operator — nyalakan/matikan, kirim perintah, berkas, backup</option>
            </select>
          </label>
          <div className="btns">
            <button type="submit" className="p" disabled={busy || !identifier.trim()}>
              {busy ? "Menyimpan…" : "Simpan akses"}
            </button>
          </div>
          <p className="hint" style={{ margin: 0 }}>
            Teman harus sudah punya akun panel lebih dulu. Menambahkan akses di sini tidak membuka servermu yang lain.
          </p>
        </form>
      </Panel>

      <Panel title="Daftar akses" sub={loading ? "memuat…" : `${data?.grants.length ?? 0} teman`}>
        {data?.grants.length ? (
          <ul className="list">
            {data.grants.map((g) => (
              <li key={g.user_id}>
                <div>
                  <b>{g.name}</b> <span className="mut mono">@{g.username}</span>
                </div>
                <div className="btns">
                  <span className={`chip ${g.role === "operator" ? "ok" : ""}`}>{g.role}</span>
                  <button type="button" disabled={busy} onClick={() => void toggleRole(g)}>
                    Ubah ke {g.role === "operator" ? "viewer" : "operator"}
                  </button>
                  <button type="button" className="d" disabled={busy} onClick={() => void revoke(g)}>
                    Cabut
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="pad">
            <span className="mut">{loading ? "memuat…" : "Belum ada teman yang diberi akses ke server ini."}</span>
          </div>
        )}
      </Panel>
    </div>
  );
}
