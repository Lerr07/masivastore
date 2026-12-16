"use client";

// Halaman admin Users: daftar akun panel + buat/ubah/hapus.
// Server yang dimiliki akun dihitung, tapi server tidak ikut terhapus —
// saat akun dihapus, server-nya jadi "milik admin" (owner_id NULL).

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorBanner, SkeletonLines } from "@/components/ui/States";
import { useToast } from "@/components/providers/ToastProvider";

type Row = {
  id: number;
  username: string;
  name: string;
  role: "owner" | "member";
  email: string | null;
  created_at: string;
  balance: number;
  servers: number;
};

const blank = { username: "", name: "", password: "", email: "", role: "member" as "owner" | "member" };

export default function UsersPage() {
  const { show } = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [editPw, setEditPw] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/users");
      const j = (await res.json().catch(() => ({}))) as { users?: Row[]; error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setRows(j.users ?? []);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void fetch("/api/me")
      .then((r) => r.json())
      .then((j: { user?: { role?: string } }) => {
        const admin = j.user?.role === "owner";
        setAllowed(admin);
        if (admin) void load();
      })
      .catch(() => setAllowed(false));
  }, [load]);

  const create = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show(`akun ${form.username} dibuat`);
      setForm(blank);
      await load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const patch = async (id: number, body: Record<string, unknown>) => {
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...body }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show("akun diperbarui");
      await load();
    } catch (e) {
      show((e as Error).message, "err");
    }
  };

  const remove = async (u: Row) => {
    if (!confirm(`Hapus akun "${u.username}"? ${u.servers} server akan jadi milik admin (tidak dihapus).`)) return;
    try {
      const res = await fetch(`/api/users?id=${u.id}`, { method: "DELETE" });
      const j = (await res.json().catch(() => ({}))) as { error?: string; released?: number };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show(`akun dihapus — ${j.released ?? 0} server dilepas ke admin`);
      await load();
    } catch (e) {
      show((e as Error).message, "err");
    }
  };

  if (allowed === false) return <p className="pad mut">Halaman ini hanya untuk admin.</p>;

  return (
    <>
      <div className="ph">
        <div>
          <h1>Users</h1>
          <p>Akun panel. Satu akun bisa memiliki banyak server; password juga dipakai untuk SFTP.</p>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      <Panel title="Daftar akun" sub={rows ? `${rows.length} akun` : "memuat…"}>
        {rows === null ? (
          <SkeletonLines rows={4} />
        ) : rows.length === 0 ? (
          <EmptyState title="Belum ada akun" message="Buat akun pertama di formulir bawah." />
        ) : (
          <div className="list">
            {rows.map((u) => (
              <div key={u.id} className="row">
                <div className="nm">
                  <b>
                    {u.name} <span className="mono">@{u.username}</span>
                  </b>
                  <span>
                    {u.role === "owner" ? "admin" : "klien"}
                    {u.email ? ` · ${u.email}` : " · tanpa email"}
                    {` · ${u.servers} server`}
                    {u.balance ? ` · saldo ${u.balance}` : ""}
                  </span>
                </div>
                <div className="acts">
                  <select value={u.role} onChange={(e) => void patch(u.id, { role: e.target.value })}>
                    <option value="member">klien</option>
                    <option value="owner">admin</option>
                  </select>
                  <button className="s" onClick={() => setEditId(editId === u.id ? null : u.id)}>
                    {editId === u.id ? "tutup" : "password"}
                  </button>
                  <button className="s" onClick={() => void remove(u)}>
                    hapus
                  </button>
                </div>
                {editId === u.id ? (
                  <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                    <input
                      type="password"
                      value={editPw}
                      onChange={(e) => setEditPw(e.target.value)}
                      placeholder="password baru (min 8)"
                      style={{ maxWidth: 240 }}
                    />
                    <button
                      className="p"
                      disabled={editPw.length < 8}
                      onClick={() => {
                        void patch(u.id, { password: editPw }).then(() => {
                          setEditPw("");
                          setEditId(null);
                        });
                      }}
                    >
                      simpan password
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Buat akun" sub="username dipakai untuk login panel & SFTP">
        <div className="pad">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
            style={{ display: "grid", gap: 12, maxWidth: 520 }}
          >
            <label>
              <span className="hint">Username</span>
              <input
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
                placeholder="budi"
                className="mono"
              />
            </label>
            <label>
              <span className="hint">Nama tampilan</span>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Budi" />
            </label>
            <label>
              <span className="hint">Email (opsional)</span>
              <input
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="budi@mail.com"
                className="mono"
              />
            </label>
            <label>
              <span className="hint">Password (min 8)</span>
              <input
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </label>
            <label>
              <span className="hint">Peran</span>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value === "owner" ? "owner" : "member" })}
              >
                <option value="member">klien</option>
                <option value="owner">admin</option>
              </select>
            </label>
            <div>
              <button type="submit" className="p" disabled={busy || form.username.length < 3 || form.password.length < 8}>
                {busy ? "menyimpan…" : "Buat akun"}
              </button>
            </div>
          </form>
        </div>
      </Panel>
    </>
  );
}
