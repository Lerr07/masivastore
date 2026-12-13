"use client";

// Pengguna server (tab Users): akses tambahan untuk akun lain.
// operator = operasi harian, viewer = hanya baca.

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { SkeletonLines } from "@/components/ui/States";

type Grant = { user_id: number; username: string; name: string; role: "operator" | "viewer" };
type Candidate = { id: number; username: string; name: string; role: string };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

export function UsersPanel({ uuid, canShare, currentName }: { uuid: string; canShare: boolean; currentName?: string }) {
  const { show } = useToast();
  const [grants, setGrants] = useState<Grant[] | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<"operator" | "viewer">("operator");
  const [busy, setBusy] = useState(false);
  const [renameInput, setRenameInput] = useState(currentName ?? "");

  const load = useCallback(async () => {
    try {
      const r = await api<{ grants: Grant[]; candidates: Candidate[] }>(
        `/api/wings/users?uuid=${encodeURIComponent(uuid)}`,
      );
      setGrants(r.grants);
      setCandidates(r.candidates);
    } catch (e) {
      show((e as Error).message, "err");
      setGrants([]);
    }
  }, [uuid, show]);

  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    if (!username.trim()) return;
    setBusy(true);
    try {
      await api("/api/wings/users", { method: "POST", body: JSON.stringify({ uuid, username: username.trim(), role }) });
      show("akses ditambahkan");
      setUsername("");
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (g: Grant) => {
    if (!confirm(`Cabut akses ${g.username}?`)) return;
    setBusy(true);
    try {
      await api(`/api/wings/users?uuid=${encodeURIComponent(uuid)}&user_id=${g.user_id}`, { method: "DELETE" });
      show("akses dicabut");
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const available = candidates.filter((c) => !grants?.some((g) => g.user_id === c.id));

  const rename = async () => {
    const next = renameInput.trim();
    if (!next || next === currentName) {
      show("nama belum berubah");
      return;
    }
    setBusy(true);
    try {
      await api("/api/wings/server", { method: "PATCH", body: JSON.stringify({ uuid, name: next }) });
      show("nama server diubah");
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {/* Rename pindah ke sini (dari header): satu tempat untuk identitas & akses. */}
      {canShare ? (
        <div className="fm-bar">
          <input
            value={renameInput}
            onChange={(e) => setRenameInput(e.target.value)}
            placeholder="nama server"
            maxLength={40}
            style={{ minWidth: 200 }}
          />
          <button type="button" disabled={busy || !renameInput.trim() || renameInput.trim() === currentName} onClick={() => void rename()}>
            Rename
          </button>
        </div>
      ) : null}
      {canShare ? (
        <div className="fm-bar">
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="username akun"
            list="srv-user-candidates"
            style={{ minWidth: 200 }}
          />
          <datalist id="srv-user-candidates">
            {available.map((c) => (
              <option key={c.id} value={c.username}>
                {c.name}
              </option>
            ))}
          </datalist>
          <select value={role} onChange={(e) => setRole(e.target.value as "operator" | "viewer")}>
            <option value="operator">operator — bisa mengubah</option>
            <option value="viewer">viewer — hanya lihat</option>
          </select>
          <button type="button" className="p" disabled={busy || !username.trim()} onClick={() => void add()}>
            Tambah pengguna
          </button>
        </div>
      ) : null}

      {grants === null ? (
        <SkeletonLines rows={3} />
      ) : grants.length === 0 ? (
        <p className="pad mut">belum ada pengguna tambahan — hanya pemilik server</p>
      ) : (
        <div className="list">
          {grants.map((g) => (
            <div key={g.user_id} className="row">
              <div className="nm">
                <b style={{ fontSize: 13 }}>{g.name}</b>
                <span className="mono">
                  {g.username} · {g.role}
                </span>
              </div>
              {canShare ? (
                <div className="btns">
                  <button type="button" className="d" disabled={busy} onClick={() => void revoke(g)}>
                    Cabut
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
      <p className="pad mut" style={{ fontSize: 12 }}>
        Pemilik server selalu punya akses penuh dan tidak muncul di daftar ini.
      </p>
    </div>
  );
}
