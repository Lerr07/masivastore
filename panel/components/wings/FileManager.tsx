"use client";

// Tab Files: panel "Berkas server" — ikon jenis berkas, remah path bisa
// diklik, pencarian langsung di folder aktif, tabel Nama/Ukuran/Diubah/aksi.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";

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

function stamp(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" });
}

/** Ikon garis 16px per jenis entri: folder, arsip, teks, gambar, biner. */
function FileIcon({ f }: { f: FileInfo }) {
  const ext = f.name.toLowerCase().split(".").pop() ?? "";
  const d = f.directory
    ? "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
    : /^(zip|tar|gz|jar)$/.test(ext)
      ? "M4 6h16v13H4zM4 10h16M9 6v4M12 6v4"
      : /^(json|yml|yaml|txt|properties|log|conf|md|toml|ini)$/.test(ext)
        ? "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"
        : /^(png|jpg|jpeg|gif|webp)$/.test(ext)
          ? "M4 5h16v14H4zM8 10a1.4 1.4 0 1 0 0-2.8A1.4 1.4 0 0 0 8 10zM4 17l5-5 4 4 3-3 4 4"
          : "M6 3h8l4 4v14H6zM14 3v4h4";
  return (
    <svg className="fm-ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function FileManager({ uuid }: { uuid: string }) {
  const { show } = useToast();
  const [dir, setDir] = useState("");
  const [items, setItems] = useState<FileInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(
    async (d: string) => {
      setError(null);
      try {
        setItems(await api<FileInfo[]>(`/api/wings/files?uuid=${encodeURIComponent(uuid)}&op=list&path=${encodeURIComponent(d)}`));
      } catch (e) {
        setError((e as Error).message);
        setItems([]);
      }
    },
    [uuid],
  );

  useEffect(() => {
    void load(dir);
  }, [dir, load]);

  const parent = dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "";
  const parts = dir ? dir.split("/") : [];

  const openFile = async (f: FileInfo) => {
    setBusy("open");
    try {
      const r = await api<{ content: string }>(
        `/api/wings/files?uuid=${encodeURIComponent(uuid)}&op=read&path=${encodeURIComponent(f.path)}`,
      );
      setEditing(f.path);
      setContent(r.content);
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!editing) return;
    setBusy("save");
    try {
      await api(`/api/wings/files`, { method: "POST", body: JSON.stringify({ uuid, op: "write", path: editing, content }) });
      show("tersimpan");
      setEditing(null);
      void load(dir);
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  };

  const act = async (op: string, payload: Record<string, unknown>, msg: string, tag = op) => {
    setBusy(tag);
    try {
      await api(`/api/wings/files`, { method: "POST", body: JSON.stringify({ uuid, op, ...payload }) });
      show(msg);
      void load(dir);
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  };

  const onUpload = async (files: File[]) => {
    if (!files.length) return;
    setBusy("upload");
    let ok = 0;
    for (const file of files) {
      try {
        const buf = new Uint8Array(await file.arrayBuffer());
        let bin = "";
        const CH = 0x8000;
        for (let i = 0; i < buf.length; i += CH) bin += String.fromCharCode(...buf.subarray(i, i + CH));
        await api("/api/wings/files", {
          method: "POST",
          body: JSON.stringify({
            uuid,
            op: "upload",
            path: dir ? `${dir}/${file.name}` : file.name,
            content: btoa(bin),
          }),
        });
        ok += 1;
      } catch (e) {
        show(`${file.name}: ${(e as Error).message}`, "err");
      }
    }
    setBusy(null);
    if (ok) show(`${ok} berkas diunggah`);
    void load(dir);
  };

  const list = useMemo(() => {
    const all = items ?? [];
    const term = q.trim().toLowerCase();
    return term ? all.filter((f) => f.name.toLowerCase().includes(term)) : all;
  }, [items, q]);

  return (
    <>
      <Panel
        title="Berkas server"
        sub={items === null ? "memuat…" : q ? `${list.length} dari ${items.length} entri` : `${items.length} entri`}
        right={
          <>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={busy !== null}>
              {busy === "upload" ? "Mengunggah…" : "Unggah"}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => {
                const name = prompt("Nama folder baru:");
                if (name) void act("mkdir", { path: dir ? `${dir}/${name}` : name }, "folder dibuat", "mkdir");
              }}
            >
              Folder
            </button>
            <button type="button" className="ghost" disabled={!dir || busy !== null} onClick={() => setDir(parent)}>
              ↑ Naik
            </button>
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              aria-label="Pilih berkas untuk diunggah"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []);
                e.target.value = "";
                void onUpload(picked);
              }}
            />
          </>
        }
      >
        <div className="fm-bar">
          <div className="search">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="6.2" />
              <path d="M20 20l-4.2-4.2" />
            </svg>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="cari berkas di folder ini…"
              aria-label="Cari berkas"
            />
          </div>
        </div>

        <div className="fm-crumb">
          {dir ? (
            <button type="button" onClick={() => setDir("")}>
              root
            </button>
          ) : (
            <span className="cur">root</span>
          )}
          {parts.map((p, i) => {
            const target = parts.slice(0, i + 1).join("/");
            const last = i === parts.length - 1;
            return (
              <span key={target} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
                <span className="sep">/</span>
                {last ? (
                  <span className="cur">{p}</span>
                ) : (
                  <button type="button" onClick={() => setDir(target)}>
                    {p}
                  </button>
                )}
              </span>
            );
          })}
        </div>

        {error ? (
          <div className="pad">
            <p className="mut" style={{ color: "var(--bad)", margin: 0 }}>
              {error}
            </p>
          </div>
        ) : null}

        <div className="tw">
          <table className="ct">
            <colgroup>
              <col />
              <col style={{ width: 96 }} />
              <col style={{ width: 150 }} />
              <col style={{ width: 340 }} />
            </colgroup>
            <thead>
              <tr>
                <th>Nama</th>
                <th className="num">Ukuran</th>
                <th>Diubah</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items === null ? (
                <tr>
                  <td colSpan={4} className="mut">
                    memuat…
                  </td>
                </tr>
              ) : list.length === 0 ? (
                <tr>
                  <td colSpan={4} className="mut">
                    folder kosong — pakai Unggah untuk menambah berkas
                  </td>
                </tr>
              ) : (
                list.map((f) => (
                  <tr key={f.path}>
                    <td data-l="Nama">
                      <span className="fm-name">
                        <FileIcon f={f} />
                        {f.directory ? (
                          <button type="button" onClick={() => setDir(f.path)}>
                            {f.name}/
                          </button>
                        ) : (
                          <span style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{f.name}</span>
                        )}
                      </span>
                    </td>
                    <td className="num" data-l="Ukuran">
                      {f.directory ? "—" : human(f.size)}
                    </td>
                    <td className="mut" data-l="Diubah">
                      {stamp(f.modified)}
                    </td>
                    <td className="acts" data-l="" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      {!f.directory ? (
                        <button type="button" disabled={busy !== null} onClick={() => void openFile(f)} style={{ marginRight: 6 }}>
                          Buka
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busy !== null}
                        style={{ marginRight: 6 }}
                        onClick={() => {
                          const out = dir ? `${dir}/${f.name}.zip` : `${f.name}.zip`;
                          void act("zip", { paths: [f.path], out }, "di-zip", `zip:${f.path}`);
                        }}
                      >
                        Zip
                      </button>
                      {!f.directory && /\.zip$/i.test(f.name) ? (
                        <button
                          type="button"
                          disabled={busy !== null}
                          style={{ marginRight: 6 }}
                          onClick={() => void act("unzip", { path: f.path }, "diekstrak", `unzip:${f.path}`)}
                        >
                          Ekstrak
                        </button>
                      ) : null}
                      {!f.directory ? (
                        <a
                          className="btn"
                          style={{ marginRight: 6 }}
                          href={`/api/wings/files?uuid=${encodeURIComponent(uuid)}&op=download&path=${encodeURIComponent(f.path)}`}
                        >
                          Unduh
                        </a>
                      ) : null}
                      <button
                        type="button"
                        disabled={busy !== null}
                        style={{ marginRight: 6 }}
                        onClick={() => {
                          const name = prompt("Nama baru:", f.name);
                          if (name && name !== f.name) {
                            void act("rename", { path: f.path, to: dir ? `${dir}/${name}` : name }, "diganti namanya", "rename");
                          }
                        }}
                      >
                        Ganti
                      </button>
                      <button
                        type="button"
                        className="d"
                        disabled={busy !== null}
                        onClick={() => {
                          if (confirm(`Hapus ${f.name}?`)) void act("delete", { path: f.path }, "dihapus", "delete");
                        }}
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {editing ? (
        <Panel
          title={editing}
          sub="editor teks"
          right={
            <>
              <button type="button" className="ghost" disabled={busy !== null} onClick={() => setEditing(null)}>
                Tutup
              </button>
              <button type="button" className="p" disabled={busy !== null} onClick={() => void save()}>
                {busy === "save" ? "Menyimpan…" : "Simpan"}
              </button>
            </>
          }
        >
          <div className="pad">
            <textarea
              className="editor"
              spellCheck={false}
              aria-label="Isi berkas"
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          </div>
        </Panel>
      ) : null}
    </>
  );
}
