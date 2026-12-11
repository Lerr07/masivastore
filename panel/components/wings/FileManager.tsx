"use client";

// Tab Files: panel "Berkas server" dengan tabel Nama/Ukuran/Diubah/aksi,
// toolbar Unggah + Naik di kepala panel, editor teks sebagai panel terpisah —
// bentuk yang sama dengan panel referensi.

import { useCallback, useEffect, useRef, useState } from "react";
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

export function FileManager({ uuid }: { uuid: string }) {
  const { show } = useToast();
  const [dir, setDir] = useState("");
  const [items, setItems] = useState<FileInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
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

  const list = items ?? [];

  return (
    <>
      <Panel
        title={dir ? `Berkas · ${dir}` : "Berkas server"}
        sub={items === null ? "memuat…" : `${list.length} entri`}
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
                      {f.directory ? (
                        <button
                          type="button"
                          className="ghost"
                          style={{ padding: 0, fontWeight: 600 }}
                          onClick={() => setDir(f.path)}
                        >
                          {f.name}/
                        </button>
                      ) : (
                        <span style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{f.name}</span>
                      )}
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
