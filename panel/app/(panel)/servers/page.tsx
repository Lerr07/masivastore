"use client";

// Halaman Servers: tabel yang sama dengan Dashboard, ditambah aksi Hapus.
// Dua tingkat: lepas dari daftar (agent tetap hidup) vs hapus total dari mesin.
// Keduanya dikonfirmasi terpisah dan tercatat di tabel audit.

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useServers } from "@/components/providers/ServersProvider";
import { useToast } from "@/components/providers/ToastProvider";
import { DeleteServerDialog } from "@/components/dashboard/DeleteServerDialog";
import type { DialogChoice } from "@/components/dashboard/DeleteServerDialog";
import { ServerTable } from "@/components/dashboard/ServerTable";
import { Icon } from "@/components/shell/Icon";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorBanner } from "@/components/ui/States";
import { isOn } from "@/lib/format";
import type { ServerRow } from "@/lib/types";

export default function ServersPage() {
  const { rows, error, loading, refresh, role } = useServers();
  const { show } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<ServerRow | null>(null);
  const [query, setQuery] = useState("");
  const masalah = useSearchParams().get("masalah") === "1";

  const slugOf = (row: ServerRow) => (typeof row.status?.slug === "string" ? row.status.slug : "");

  const remove = async (row: ServerRow, choice: DialogChoice) => {
    if (busy) return;
    setPending(null);

    const purge = choice === "purge";
    const slug = slugOf(row);

    setBusy(row.id);
    try {
      const query = purge ? `?purge=1&confirm=${encodeURIComponent(slug)}&keep=0` : "";
      const res = await fetch(`/api/servers/${encodeURIComponent(row.id)}${query}`, { method: "DELETE" });
      const json = (await res.json().catch(() => ({ error: "respons bukan JSON" }))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      show(purge ? `${row.name} dihapus total dari mesin` : `${row.name} dilepas dari daftar`);
      refresh();
    } catch (e) {
      show(`gagal: ${(e as Error).message}`, "err");
    } finally {
      setBusy(null);
    }
  };

  const alive = rows.filter((r) => isOn(r.status)).length;

  const q = query.trim().toLowerCase();
  const base = masalah ? rows.filter((r) => !isOn(r.status)) : rows;
  const shown = q
    ? base.filter((r) => r.name.toLowerCase().includes(q) || (r.host ?? "").toLowerCase().includes(q))
    : base;

  return (
    <>
      <div className="ph">
        <div>
          <h1>{masalah ? "Butuh perhatian" : "Servers"}</h1>
          <p>
            {loading
              ? "memuat status server…"
              : masalah
                ? `${base.length} server tidak hidup · dari ${rows.length} terdaftar`
                : q
                  ? `${shown.length} dari ${rows.length} server cocok`
                  : `${rows.length} server · ${alive} hidup`}
          </p>
        </div>
        {role === "owner" ? (
          <div className="act">
            <Link className="btn" href="/add">
              Tambah agent
            </Link>
          </div>
        ) : null}
      </div>

      {error ? <ErrorBanner message={`Status server gagal dimuat: ${error}`} onRetry={refresh} /> : null}

      <Panel
        title={role === "owner" ? "Semua server" : "Server saya"}
        sub={busy ? "menghapus…" : undefined}
        right={
          masalah ? (
            <Link className="btn" href="/servers">
              Semua server
            </Link>
          ) : rows.length > 4 ? (
            <label className="search">
              <Icon name="search" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama atau mesin…"
                aria-label="Cari server"
              />
            </label>
          ) : undefined
        }
      >
        {shown.length === 0 && q ? (
          <EmptyState
            title="Tidak ada yang cocok"
            message={`Tidak ada server dengan nama atau mesin yang mengandung “${query.trim()}”.`}
            action={
              <button type="button" onClick={() => setQuery("")} style={{ marginTop: 8 }}>
                Hapus pencarian
              </button>
            }
          />
        ) : (
          <ServerTable rows={shown} withDelete={role === "owner"} onDelete={(row) => setPending(row)} />
        )}
      </Panel>

      {pending ? (
        <DeleteServerDialog
          name={pending.name}
          slug={slugOf(pending)}
          onClose={() => setPending(null)}
          onChoose={(choice) => void remove(pending, choice)}
        />
      ) : null}

      {role === "owner" ? (
        <p className="hint">
          Hapus dari daftar hanya melepas agent dari panel. Hapus total meminta agent menghapus world, folder server,
          dan unit systemd-nya sendiri — hanya tersedia untuk server yang melaporkan slug.
        </p>
      ) : null}
    </>
  );
}
