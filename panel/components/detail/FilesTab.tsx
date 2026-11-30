"use client";

// Tab Berkas: penjelajah folder server + editor teks + unggah + zip.
// Path selalu relatif terhadap folder server; agent yang menolak path di luar itu.

import { useRef, useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorBanner, SkeletonRows } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jget, jpost } from "@/lib/api";
import type { ServerRow } from "@/lib/types";

type Entry = { name: string; dir: boolean; size: number; mtime: string; text: boolean };
type Payload = { dir?: string; items?: Entry[]; root?: string };
type FileBody = { path: string; content: string; size?: number };

const MAX_UPLOAD = 128 * 1024 * 1024;

function fmtSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result);
      resolve(text.slice(text.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new Error("berkas tidak terbaca"));
    reader.readAsDataURL(file);
  });
}

export function FilesTab({ row }: { row: ServerRow }) {
  const base = `/api/server/${encodeURIComponent(row.id)}`;
  const { show } = useToast();

  const [dir, setDir] = useState("");
  const { data, error, loading, reload } = useFetch<Payload>(`${base}/files?dir=${encodeURIComponent(dir)}`);

  const [editor, setEditor] = useState<FileBody | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const items = data?.items ?? [];
  const currentDir = data?.dir ?? dir;

  const openFile = async (path: string) => {
    setBusy("open");
    try {
      const body = await jget<FileBody>(`${base}/files?read=${encodeURIComponent(path)}`);
      setEditor(body);
      setDraft(body.content ?? "");
    } catch (e) {
      show(`gagal membuka: ${(e as Error).message}`, "err");
    } finally {
      setBusy(null);
    }
  };

  const saveFile = async () => {
    if (!editor) return;
    setBusy("save");
    try {
      await jpost(`${base}/files`, { op: "write", path: editor.path, content: draft });
      show(`tersimpan: ${editor.path}`);
      setEditor(null);
      reload();
    } catch (e) {
      show(`gagal menyimpan: ${(e as Error).message}`, "err");
    } finally {
      setBusy(null);
    }
  };

  const zipPath = async (path: string) => {
    setBusy(`zip:${path}`);
    try {
      const res = await jpost<{ result?: { name?: string; mb?: number } }>(`${base}/files`, { op: "zip", path });
      const r = res.result ?? {};
      show(`zip dibuat: ${r.name ?? "ok"}${r.mb ? ` · ${r.mb} MB` : ""}`);
      reload();
    } catch (e) {
      show(`gagal zip: ${(e as Error).message}`, "err");
    } finally {
      setBusy(null);
    }
  };

  const upload = async (files: File[]) => {
    if (!files.length) return;
    let ok = 0;
    for (const file of files) {
      if (file.size > MAX_UPLOAD) {
        show(`${file.name} terlalu besar (maks 128 MB)`, "err");
        continue;
      }
      setBusy(`upload:${file.name}`);
      try {
        await jpost(`${base}/files`, {
          op: "upload",
          dir: currentDir,
          name: file.name,
          b64: await fileToBase64(file),
        });
        ok += 1;
      } catch (e) {
        show(`gagal ${file.name}: ${(e as Error).message}`, "err");
      }
    }
    setBusy(null);
    if (ok) show(`${ok} berkas diunggah ke ${currentDir || "folder server"}`);
    reload();
  };

  const goUp = () => {
    const parts = currentDir.split("/").filter(Boolean);
    parts.pop();
    setDir(parts.join("/"));
  };

  return (
    <>
      <Panel
        title={currentDir ? `Berkas · ${currentDir}` : "Berkas server"}
        sub={`${items.length} entri`}
        right={
          <>
            <button type="button" onClick={() => uploadRef.current?.click()} disabled={busy !== null}>
              {busy?.startsWith("upload:") ? "Mengunggah…" : "Unggah"}
            </button>
            <button type="button" className="ghost" onClick={goUp} disabled={!currentDir}>
              ↑ Naik
            </button>
            <input
              ref={uploadRef}
              type="file"
              multiple
              hidden
              aria-label="Pilih berkas untuk diunggah"
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                e.target.value = "";
                void upload(list);
              }}
            />
          </>
        }
      >
        {error ? (
          <div className="pad">
            <ErrorBanner message={`Gagal membaca folder: ${error}`} onRetry={reload} />
          </div>
        ) : null}

        <div className="tw">
          <table className="ct">
            <colgroup>
              <col />
              <col style={{ width: 100 }} />
              <col style={{ width: 140 }} />
              <col style={{ width: 210 }} />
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
              {loading && items.length === 0 ? <SkeletonRows rows={4} cols={4} /> : null}

              {!loading && !error && items.length === 0 ? (
                <tr className="tbl-empty">
                  <td colSpan={4} style={{ padding: 0 }}>
                    <EmptyState title="Folder kosong" message="Tidak ada berkas di folder ini. Pakai Unggah untuk menambah." />
                  </td>
                </tr>
              ) : null}

              {items.map((entry) => {
                const full = currentDir ? `${currentDir}/${entry.name}` : entry.name;
                return (
                  <tr key={full}>
                    <td data-l="Nama">
                      {entry.dir ? (
                        <button
                          type="button"
                          className="ghost"
                          style={{ padding: 0, fontWeight: 600 }}
                          onClick={() => setDir(full)}
                        >
                          {entry.name}/
                        </button>
                      ) : (
                        <span style={{ fontWeight: 600 }}>{entry.name}</span>
                      )}
                    </td>
                    <td className="num" data-l="Ukuran">
                      {entry.dir ? "—" : fmtSize(entry.size)}
                    </td>
                    <td className="mut" data-l="Diubah">
                      {entry.mtime || ""}
                    </td>
                    <td className="acts" data-l="" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      {!entry.dir && entry.text ? (
                        <button type="button" onClick={() => void openFile(full)} disabled={busy !== null} style={{ marginRight: 6 }}>
                          {busy === "open" ? "…" : "Buka"}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void zipPath(full)}
                        disabled={busy !== null}
                        title={`Buat ${entry.name}.zip`}
                        style={{ marginRight: 6 }}
                      >
                        {busy === `zip:${full}` ? "…" : "Zip"}
                      </button>
                      {!entry.dir ? (
                        <a className="btn" href={`${base}/dl/file?path=${encodeURIComponent(full)}`}>
                          Unduh
                        </a>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {editor ? (
        <Panel
          title={editor.path}
          sub={fmtSize(editor.size)}
          right={
            <>
              <button type="button" className="ghost" onClick={() => setEditor(null)} disabled={busy !== null}>
                Tutup
              </button>
              <button type="button" className="p" onClick={() => void saveFile()} disabled={busy !== null}>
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
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </div>
        </Panel>
      ) : null}
    </>
  );
}
