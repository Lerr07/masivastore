"use client";

// File manager server — langsung di volume Wings (panel satu host dengan node).

import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";

type FileInfo = {
  name: string;
  path: string;
  directory: boolean;
  size: number;
  modified: string;
  mode: number;
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

function human(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const u = ["K", "M", "G", "T"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(1)} ${u[i]}B`;
}

export function FileManager({ uuid }: { uuid: string }) {
  const { show } = useToast();
  const [dir, setDir] = useState("");
  const [items, setItems] = useState<FileInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async (d: string) => {
    setError(null);
    try {
      setItems(await api<FileInfo[]>(`/api/wings/files?uuid=${encodeURIComponent(uuid)}&op=list&path=${encodeURIComponent(d)}`));
    } catch (e) {
      setError((e as Error).message);
      setItems([]);
    }
  }, [uuid]);

  useEffect(() => {
    void load(dir);
  }, [dir, load]);

  const parent = dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "";

  const crumbs = dir ? dir.split("/") : [];

  const openFile = async (f: FileInfo) => {
    try {
      const r = await api<{ content: string }>(`/api/wings/files?uuid=${encodeURIComponent(uuid)}&op=read&path=${encodeURIComponent(f.path)}`);
      setEditing(f.path);
      setContent(r.content);
    } catch (e) {
      show((e as Error).message, "err");
    }
  };

  const save = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await api(`/api/wings/files`, {
        method: "POST",
        body: JSON.stringify({ uuid, op: "write", path: editing, content }),
      });
      show("tersimpan");
      setEditing(null);
      void load(dir);
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const act = async (op: string, payload: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      await api(`/api/wings/files`, { method: "POST", body: JSON.stringify({ uuid, op, ...payload }) });
      show(msg);
      void load(dir);
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const onUpload = async (file: File) => {
    setBusy(true);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      let bin = "";
      const CH = 0x8000;
      for (let i = 0; i < buf.length; i += CH) bin += String.fromCharCode(...buf.subarray(i, i + CH));
      const target = dir ? `${dir}/${file.name}` : file.name;
      await api("/api/wings/files", {
        method: "POST",
        body: JSON.stringify({ uuid, op: "upload", path: target, content: btoa(bin) }),
      });
      show(`${file.name} diunggah`);
      void load(dir);
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="fm-bar">
        <div className="fm-crumb" style={{ padding: 0 }}>
          <button type="button" onClick={() => setDir("")} className={dir === "" ? "cur" : ""}>
            /
          </button>
          {crumbs.map((c, i) => {
            const p = crumbs.slice(0, i + 1).join("/");
            return (
              <span key={p}>
                <span className="sep">/</span>{" "}
                <button type="button" onClick={() => setDir(p)} className={p === dir ? "cur" : ""}>
                  {c}
                </button>
              </span>
            );
          })}
        </div>
        <span style={{ flex: 1 }} />
        <input
          className="search"
          placeholder="cari di folder ini…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const name = prompt("Nama folder baru:");
            if (name) void act("mkdir", { path: dir ? `${dir}/${name}` : name }, "folder dibuat");
          }}
        >
           Folder
        </button>
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
          Unggah
        </button>
        <input
          ref={fileRef}
          type="file"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onUpload(f);
            e.target.value = "";
          }}
        />
      </div>

      {error ? (
        <p className="pad mut" style={{ color: "var(--bad)" }}>
          {error}
        </p>
      ) : null}

      {items === null ? (
        <p className="pad mut">memuat…</p>
      ) : (
        <div className="list">
          {dir !== "" ? (
            <div className="row">
              <button type="button" className="ghost" onClick={() => setDir(parent)}>
                ↑ ..
              </button>
            </div>
          ) : null}
          {items
            .filter((f) => !q.trim() || f.name.toLowerCase().includes(q.trim().toLowerCase()))
            .map((f) => (
            <div key={f.path} className="row">
              <span className="fm-name">
                <span className="fm-ico">{f.directory ? "▸" : "·"}</span>
                {f.directory ? (
                  <button type="button" onClick={() => setDir(f.path)}>
                    {f.name}
                  </button>
                ) : (
                  <button type="button" onClick={() => void openFile(f)}>
                    {f.name}
                  </button>
                )}
              </span>
              <span className="mut mono" style={{ marginLeft: "auto", fontSize: 12 }}>
                {f.directory ? "" : human(f.size)}
              </span>
              <div className="btns">
                {!f.directory ? (
                  <>
                    <button type="button" onClick={() => void openFile(f)}>
                      Edit
                    </button>
                    <a
                      href={`/api/wings/files?uuid=${encodeURIComponent(uuid)}&op=download&path=${encodeURIComponent(f.path)}`}
                      className="btn"
                      style={{ textDecoration: "none" }}
                    >
                      Unduh
                    </a>
                  </>
                ) : null}
                {f.directory ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      // Zip isi folder jadi <nama>.zip di folder induk.
                      const out = dir ? `${dir}/${f.name}.zip` : `${f.name}.zip`;
                      void act("zip", { paths: [f.path], out }, "di-zip");
                    }}
                  >
                    Zip
                  </button>
                ) : null}
                {!f.directory && /\.zip$/i.test(f.name) ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act("unzip", { path: f.path }, "diekstrak")}
                  >
                    Ekstrak
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    const name = prompt("Nama baru:", f.name);
                    if (name && name !== f.name) {
                      const to = dir ? `${dir}/${name}` : name;
                      void act("rename", { path: f.path, to }, "diganti namanya");
                    }
                  }}
                >
                  Rename
                </button>
                <button
                  type="button"
                  className="d"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`Hapus ${f.name}?`)) void act("delete", { path: f.path }, "dihapus");
                  }}
                >
                  Hapus
                </button>
              </div>
            </div>
          ))}
          {items.length === 0 ? <p className="pad mut">folder kosong</p> : null}
        </div>
      )}

      {editing ? (
        <div className="panel" style={{ marginTop: 12 }}>
          <div className="ph2">
            <h2 className="mono" style={{ fontSize: 13 }}>
              {editing}
            </h2>
            <div className="right">
              <button type="button" className="ghost" onClick={() => setEditing(null)}>
                Batal
              </button>
              <button type="button" className="p" disabled={busy} onClick={() => void save()}>
                Simpan
              </button>
            </div>
          </div>
          <textarea
            className="mono"
            style={{ width: "100%", minHeight: 320, boxSizing: "border-box" }}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            spellCheck={false}
          />
        </div>
      ) : null}
    </div>
  );
}
