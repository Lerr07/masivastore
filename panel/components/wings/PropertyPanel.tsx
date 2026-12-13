"use client";

// Tab Setting: server.properties sebagai form. Nilai divalidasi di server
// (lib/properties.coerce); di sini hanya tipe input yang mengikuti spec.

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { SkeletonLines } from "@/components/ui/States";

type PropSpec = {
  key: string;
  label: string;
  kind: "bool" | "int" | "text" | "select";
  options?: string[];
  hint?: string;
  min?: number;
  max?: number;
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

export function PropertyPanel({ uuid, canWrite }: { uuid: string; canWrite: boolean }) {
  const { show } = useToast();
  const [props, setProps] = useState<PropSpec[] | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [exists, setExists] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ exists: boolean; values: Record<string, string>; props: PropSpec[] }>(
        `/api/wings/props?uuid=${encodeURIComponent(uuid)}`,
      );
      setProps(r.props);
      setValues(r.values);
      setSaved(r.values);
      setExists(r.exists);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [uuid]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    const changed: Record<string, string> = {};
    for (const [k, v] of Object.entries(values)) if (v !== saved[k]) changed[k] = v;
    if (!Object.keys(changed).length) {
      show("tidak ada yang diubah");
      return;
    }
    setBusy(true);
    try {
      await api("/api/wings/props", { method: "POST", body: JSON.stringify({ uuid, values: changed }) });
      show("tersimpan — berlaku setelah restart");
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="pad mut" style={{ color: "var(--bad)" }}>{error}</p>;
  if (!props) return <SkeletonLines rows={5} />;

  return (
    <div className="pad">
      {!exists ? (
        <p className="mut" style={{ marginTop: 0 }}>
          server.properties belum ada — server ini belum pernah start, atau memakai egg non-Java.
          Nilai default di bawah akan ditulis sebagai file baru.
        </p>
      ) : null}
      <div className="node-form" style={{ display: "grid", gap: 12, maxWidth: 560 }}>
        {props.map((p) => {
          const val = values[p.key] ?? "";
          const set = (v: string) => setValues((prev) => ({ ...prev, [p.key]: v }));
          return (
            <label key={p.key}>
              <span className="hint">
                {p.label}
                {p.hint ? ` — ${p.hint}` : ""}
              </span>
              {p.kind === "bool" ? (
                <select value={val || "false"} onChange={(e) => set(e.target.value)} disabled={!canWrite}>
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : p.kind === "select" ? (
                <select value={val} onChange={(e) => set(e.target.value)} disabled={!canWrite}>
                  {!val ? <option value="">—</option> : null}
                  {(p.options ?? []).map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              ) : p.kind === "int" ? (
                <input
                  type="number"
                  min={p.min}
                  max={p.max}
                  value={val}
                  onChange={(e) => set(e.target.value)}
                  disabled={!canWrite}
                  style={{ width: 140 }}
                />
              ) : (
                <input value={val} onChange={(e) => set(e.target.value)} disabled={!canWrite} className={p.key === "motd" ? "" : "mono"} />
              )}
            </label>
          );
        })}
        {canWrite ? (
          <div>
            <button type="button" className="p" disabled={busy} onClick={() => void save()}>
              {busy ? "menyimpan…" : "Simpan pengaturan"}
            </button>
          </div>
        ) : (
          <p className="mut">Akses Anda hanya baca di server ini.</p>
        )}
      </div>
    </div>
  );
}
