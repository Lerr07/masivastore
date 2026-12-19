"use client";

// Tab Database: database SQLite per server di dalam volume server.
// Panel yang membuat berkas, mencatat nama, dan menghapusnya — tanpa MySQL
// di node (mesin node belum menjalankan server database).

import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/ui/Panel";
import { ErrorBanner, SkeletonLines, EmptyState } from "@/components/ui/States";
import { useConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/providers/ToastProvider";
import { copyText } from "@/lib/clipboard";

type Db = { id: number; server_uuid: string; name: string; created_at: string };

export function DatabasePanel({ uuid }: { uuid: string }) {
  const { show } = useToast();
  const { confirm, ui: confirmUi } = useConfirmDialog();
  const [dbs, setDbs] = useState<Db[] | null>(null);
  const [canWrite, setCanWrite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/wings/databases?uuid=${encodeURIComponent(uuid)}`, { cache: "no-store" });
      const j = (await res.json().catch(() => ({}))) as { databases?: Db[]; can_write?: boolean; error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      setDbs(j.databases ?? []);
      setCanWrite(Boolean(j.can_write));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [uuid]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/wings/databases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uuid, name: name.trim() }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show(`database ${name.trim().toLowerCase()} dibuat`);
      setName("");
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (db: Db) => {
    const ok = await confirm({
      title: `Hapus database ${db.name}?`,
      detail: `Berkas databases/${db.name}.sqlite ikut terhapus beserta seluruh isinya. Tindakan ini tidak bisa dibatalkan.`,
      confirmLabel: "Ya, hapus database",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/wings/databases?uuid=${encodeURIComponent(uuid)}&id=${db.id}`, { method: "DELETE" });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
      show(`database ${db.name} dihapus`);
      void load();
    } catch (e) {
      show((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={() => void load()} />;
  if (dbs === null) return <SkeletonLines rows={3} />;

  return (
    <Panel title="Database" sub={`${dbs.length} database SQLite`}>
      {confirmUi}
      <div className="pad">
        <p className="hint" style={{ marginTop: 0, maxWidth: "72ch" }}>
          Setiap database adalah satu berkas SQLite nyata di <span className="mono">databases/&lt;nama&gt;.sqlite</span> di dalam
          volume server. Plugin yang mendukung SQLite bisa memakainya (mis. <span className="mono">jdbc:sqlite:databases/nama.sqlite</span>).
          Node ini belum menjalankan MySQL/MariaDB, jadi tidak ada host/port/user MySQL seperti di Pterodactyl.
        </p>

        {dbs.length === 0 ? (
          <EmptyState title="Belum ada database" message="Buat database pertama di formulir bawah." />
        ) : (
          <div className="list">
            {dbs.map((d) => (
              <div key={d.id} className="row">
                <div className="nm">
                  <b className="mono">{d.name}</b>
                  <span>
                    databases/{d.name}.sqlite · dibuat {new Date(d.created_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                  </span>
                </div>
                <div className="btns">
                  <button
                    type="button"
                    onClick={() => void copyText(`jdbc:sqlite:databases/${d.name}.sqlite`).then(() => show("URL JDBC disalin")).catch(() => show("gagal menyalin", "err"))}
                  >
                    Salin JDBC
                  </button>
                  {canWrite ? (
                    <button type="button" className="d" disabled={busy} onClick={() => void remove(d)}>
                      Hapus
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}

        {canWrite ? (
          <form
            className="cmd-bar"
            style={{ maxWidth: 460, marginTop: 14 }}
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value.toLowerCase())}
              placeholder="nama database (mis. luckyperms)"
              aria-label="Nama database"
              maxLength={32}
              className="mono"
            />
            <button type="submit" className="p" disabled={busy || name.trim().length < 2}>
              {busy ? "membuat…" : "Buat database"}
            </button>
          </form>
        ) : (
          <p className="hint" style={{ marginBottom: 0 }}>
            Akses Anda hanya baca di server ini.
          </p>
        )}
      </div>
    </Panel>
  );
}
