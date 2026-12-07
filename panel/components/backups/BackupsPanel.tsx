"use client";

// Panel Backup: daftar arsip + buat, konversi zip, unduh (streaming), hapus.
// Dipakai tab Backup di halaman detail dan halaman Backups tingkat atas.

import { useState } from "react";
import { useToast } from "@/components/providers/ToastProvider";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorBanner, SkeletonRows } from "@/components/ui/States";
import { useFetch } from "@/hooks/useFetch";
import { jpost } from "@/lib/api";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ago } from "@/lib/format";
import type { BackupItem, ServerRow } from "@/lib/types";

type Payload = { items?: BackupItem[] };

export function BackupsPanel({ row }: { row: ServerRow }) {
  const base = `/api/server/${encodeURIComponent(row.id)}`;
  const { data, error, loading, reload } = useFetch<Payload>(`${base}/backups`);
  const { show } = useToast();
  const { confirm, ui } = useConfirmDialog();
  const [busy, setBusy] = useState<string | null>(null);

  const items = data?.items ?? [];
  const total = items.reduce((sum, b) => sum + (Number(b.mb) || 0), 0);
  const newest = [...items].sort((a, b) => String(b.mtime).localeCompare(String(a.mtime)))[0];

  const run = async (label: string, body: unknown, after?: () => void) => {
    setBusy(label);
    try {
      const res = await jpost<{ output?: string; result?: { name?: string; mb?: number } }>(`${base}/backups`, body);
      const detail = res.result?.name ? `: ${res.result.name}${res.result.mb ? ` · ${res.result.mb} MB` : ""}` : "";
      show(`${res.output || label}${detail}`);
      after?.();
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    } finally {
      setBusy(null);
    }
  };

  const create = () => {
    setBusy("create");
    void jpost(`${base}/backups`, { op: "create" })
      .then((res) => {
        const out = (res as { output?: string }).output;
        show(out || "backup dimulai");
      })
      .catch((e: unknown) => show(`gagal: ${(e as Error).message}`, "err"))
      .finally(() => {
        setBusy(null);
        // Agent menyalin world dulu; beri waktu sebelum membaca ulang daftar.
        setTimeout(reload, 4000);
      });
  };

  const restore = async (name: string) => {
    const ok = await confirm({
      title: `Pulihkan ${name}?`,
      detail:
        "Server dihentikan, dunia sekarang disimpan sebagai pre-restore-<waktu>.tar.gz, lalu arsip ini diekstrak. Salah pilih pun data sekarang tidak hilang.",
      confirmLabel: "Pulihkan backup",
    });
    if (!ok) return;
    setBusy("restore");
    void jpost<{ result?: { output?: string; safety_backup?: string | null } }>(`${base}/restore`, { name })
      .then((res) => {
        const r = res.result;
        show(`${r?.output ?? "dipulihkan"}${r?.safety_backup ? ` · snapshot: ${r.safety_backup}` : ""}`);
        setTimeout(reload, 3000);
      })
      .catch((e: unknown) => show(`gagal: ${(e as Error).message}`, "err"))
      .finally(() => setBusy(null));
  };

  const remove = async (name: string) => {
    if (
      !(await confirm({
        title: `Hapus backup ${name}?`,
        detail: "Arsip dihapus permanen dari server. Tidak bisa dibatalkan.",
        confirmLabel: "Hapus backup",
        destructive: true,
      }))
    )
      return;
    void run("delete", { op: "delete", name }, reload);
  };

  return (
    <Panel
      title={`Arsip · ${row.name}`}
      sub={
        items.length
          ? `${items.length} arsip · ${total.toFixed(2)} MB · terakhir ${ago(newest?.mtime)}`
          : undefined
      }
      right={
        <>
          <button type="button" className="p" onClick={create} disabled={busy !== null}>
            {busy === "create" ? "Membuat…" : "Backup sekarang"}
          </button>
        </>
      }
    >
      {error ? (
        <div className="pad">
          <ErrorBanner message={`Arsip tidak terbaca: ${error}`} onRetry={reload} />
        </div>
      ) : null}

      <div className="tw">
        <table className="ct">
          <colgroup>
            <col />
            <col style={{ width: 110 }} />
            <col style={{ width: 130 }} />
            <col style={{ width: 210 }} />
          </colgroup>
          <thead>
            <tr>
              <th>Nama</th>
              <th className="num">Ukuran</th>
              <th>Dibuat</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {loading && items.length === 0 ? <SkeletonRows rows={3} cols={4} /> : null}

            {!loading && !error && items.length === 0 ? (
              <tr className="tbl-empty">
                <td colSpan={4} style={{ padding: 0 }}>
                  <EmptyState
                    title="Belum ada arsip"
                    message="Tekan Backup sekarang untuk membuat arsip pertama. World disalin saat backup, jadi server boleh tetap hidup."
                  />
                </td>
              </tr>
            ) : null}

            {items.map((b) => (
              <tr key={b.name}>
                <td className="mono" data-l="Nama">
                  {b.name}
                </td>
                <td className="num" data-l="Ukuran">
                  {b.mb} MB
                </td>
                <td data-l="Dibuat" title={b.mtime}>
                  {ago(b.mtime)}
                </td>
                <td className="acts" data-l="" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <button
                    type="button"
                    disabled={busy !== null}
                    title={`Pulihkan ${b.name} ke server`}
                    onClick={() => restore(b.name)}
                    style={{ marginRight: 6 }}
                  >
                    {busy === "restore" ? "…" : "Pulihkan"}
                  </button>
                  {b.name.endsWith(".tar.gz") ? (
                    <button
                      type="button"
                      disabled={busy !== null}
                      title="Konversi ke .zip"
                      onClick={() => void run("zip", { op: "zip", name: b.name }, reload)}
                      style={{ marginRight: 6 }}
                    >
                      {busy === "zip" ? "…" : "Zip"}
                    </button>
                  ) : null}
                  <a className="btn" href={`${base}/dl/backup?name=${encodeURIComponent(b.name)}`} style={{ marginRight: 6 }}>
                    Unduh
                  </a>
                  <button
                    type="button"
                    className="d"
                    disabled={busy !== null}
                    title={`Hapus ${b.name}`}
                    onClick={() => remove(b.name)}
                  >
                    {busy === "delete" ? "…" : "Hapus"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
